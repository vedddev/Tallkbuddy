"""Compact native shell. Live capture stays disabled until its GUI worker exists."""

from dataclasses import replace
import os
import time
from typing import Any, Callable

from PySide6.QtCore import Qt, QSettings, QTimer, Slot
from PySide6.QtGui import QCloseEvent, QGuiApplication
from PySide6.QtWidgets import (
    QApplication, QComboBox, QDialog, QDialogButtonBox, QFrame, QHBoxLayout, QLabel,
    QLineEdit, QMainWindow, QMessageBox, QPlainTextEdit, QProgressBar, QPushButton,
    QDoubleSpinBox, QScrollArea, QSpinBox, QSystemTrayIcon, QVBoxLayout, QWidget,
)

from desktop_bridge.config import load_language_registry
from desktop_bridge.live_client import LiveClientError, language_code, server_origin

from desktop_companion.activity_detection import (
    SUPPORTED_APPS, Observation, SuggestionPolicy,
    WindowsActivityProvider, classify,
)
from desktop_companion.activity_notice import ActivityNotice, NAMES
from desktop_companion.auth import DesktopAuth
from desktop_companion.audio_sources import MicrophoneSource
from desktop_companion.backend import BackendConnectionFactory
from desktop_companion.devices import DeviceSnapshot, device_label, discover_devices
from desktop_companion.live_worker import LiveWorker
from desktop_companion.floating import FloatingCaptions
from desktop_companion.hotkeys import HotkeyError, HotkeyManager
from desktop_companion.loopback_capture import LoopbackEndpoint, LoopbackSource, list_loopback_endpoints, select_loopback
from desktop_companion.playback import is_virtual_cable_output
from desktop_companion.session import SessionController, SessionState, SessionTransitionError
from desktop_companion.settings import CompanionSettings
from desktop_companion.theme import ToggleSwitch, stylesheet
from desktop_companion.tray import CompanionTray, app_icon
from desktop_companion.web_control import DesktopWebControl
from desktop_companion.workers import TaskThread


def muted(text: str) -> QLabel:
    label = QLabel(text)
    label.setObjectName("muted")
    label.setWordWrap(True)
    return label


def field(label: str, widget: QWidget) -> QWidget:
    holder = QWidget()
    holder.setObjectName("field")
    layout = QVBoxLayout(holder)
    layout.setContentsMargins(0, 0, 0, 0)
    layout.setSpacing(5)
    title = QLabel(label)
    title.setBuddy(widget)
    layout.addWidget(title)
    layout.addWidget(widget)
    return holder


def card() -> tuple[QFrame, QVBoxLayout]:
    frame = QFrame()
    frame.setObjectName("card")
    layout = QVBoxLayout(frame)
    layout.setContentsMargins(17, 16, 17, 16)
    layout.setSpacing(10)
    return frame, layout


class PairingDialog(QDialog):
    """Independent window so a hidden dashboard cannot hide the pairing prompt."""

    def __init__(self, server: str, connect: Callable[[str], None]) -> None:
        super().__init__(None, Qt.WindowType.Window)
        self.setWindowTitle("Connect TalkBuddy Desktop")
        self.setMinimumWidth(380)
        self.setModal(False)
        self.server = server
        self._connect = connect
        self._busy = False
        layout = QVBoxLayout(self)
        layout.addWidget(muted(f"Website backend: {server}\nCheck that this matches your TalkBuddy website. Paste its one-time code below."))
        self.code = QLineEdit()
        self.code.setAccessibleName("One-time pairing code")
        self.code.setMaxLength(128)
        layout.addWidget(self.code)
        self.error = muted("")
        self.error.setAccessibleName("Pairing error")
        layout.addWidget(self.error)
        actions = QHBoxLayout()
        self.paste_button = QPushButton("Paste")
        self.connect_button = QPushButton("Connect")
        self.cancel_button = QPushButton("Cancel")
        actions.addWidget(self.paste_button)
        actions.addStretch()
        actions.addWidget(self.cancel_button)
        actions.addWidget(self.connect_button)
        layout.addLayout(actions)
        self.paste_button.clicked.connect(lambda: self.code.setText(QGuiApplication.clipboard().text().strip()))
        self.connect_button.clicked.connect(self.submit)
        self.code.returnPressed.connect(self.submit)
        self.cancel_button.clicked.connect(self.reject)

    def submit(self) -> None:
        if self._busy:
            return
        code = self.code.text().strip()
        if not 32 <= len(code) <= 128:
            self.error.setText("Enter the complete code shown on the website.")
            return
        self.error.setText("")
        self._busy = True
        self.connect_button.setEnabled(False)
        self._connect(code)

    def failed(self, message: str) -> None:
        if not self.isVisible():
            return
        self._busy = False
        self.error.setText(message)
        self.connect_button.setEnabled(True)
        self.code.clear()
        self.code.setFocus()

    def closeEvent(self, event: QCloseEvent) -> None:  # type: ignore[override]
        self.code.clear()
        super().closeEvent(event)


class SettingsDialog(QDialog):
    def __init__(self, value: CompanionSettings, *, signed_in: bool,
                 session_active: bool = False, parent: QWidget) -> None:
        super().__init__(parent)
        self.setWindowTitle("TalkBuddy settings")
        self.setMinimumWidth(420)
        self.resize(460, 650)
        self.value = value
        self.reset_position_requested = False
        outer = QVBoxLayout(self)
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.Shape.NoFrame)
        container = QWidget()
        scroll.setWidget(container)
        outer.addWidget(scroll)
        layout = QVBoxLayout(container)
        layout.setSpacing(13)
        layout.addWidget(muted("Only non-sensitive preferences are saved. Passwords and session cookies stay in memory."))
        self.server = QLineEdit(value.server)
        self.server.setAccessibleName("Backend server origin")
        self.server.setEnabled(not signed_in)
        layout.addWidget(field("Backend server origin", self.server))
        if signed_in:
            layout.addWidget(muted("Sign out before changing the backend server."))
        self.theme = QComboBox()
        self.theme.addItem("Dark", "dark")
        self.theme.addItem("Light", "light")
        self.theme.setCurrentIndex(0 if value.theme == "dark" else 1)
        layout.addWidget(field("Appearance", self.theme))
        self.minimize = ToggleSwitch("Minimize to tray when closing the window")
        self.minimize.setChecked(value.minimize_to_tray)
        layout.addWidget(self.minimize)
        self.history = ToggleSwitch("Save translation history")
        self.history.setChecked(False)
        self.history.setEnabled(False)
        self.history.setToolTip("Desktop history saving requires a consent-aware owned session and is not available yet.")
        layout.addWidget(self.history)
        layout.addWidget(muted("History is off. This companion does not record audio or save transcripts."))
        layout.addWidget(QLabel("Floating captions"))
        self.floating_enabled = ToggleSwitch("Show floating widget")
        self.floating_enabled.setChecked(value.floating_enabled)
        layout.addWidget(self.floating_enabled)
        self.always_on_top = ToggleSwitch("Keep floating widget above other windows")
        self.always_on_top.setChecked(value.always_on_top)
        layout.addWidget(self.always_on_top)
        self.caption_mode = QComboBox()
        self.caption_mode.addItem("Bilingual", "bilingual")
        self.caption_mode.addItem("Translated only", "translated")
        self.caption_mode.setCurrentIndex(self.caption_mode.findData(value.caption_mode))
        layout.addWidget(field("Caption display", self.caption_mode))
        self.caption_font_size = QSpinBox()
        self.caption_font_size.setRange(10, 24)
        self.caption_font_size.setValue(value.caption_font_size)
        layout.addWidget(field("Caption font size (pt)", self.caption_font_size))
        self.caption_opacity = QDoubleSpinBox()
        self.caption_opacity.setRange(0.55, 1.0)
        self.caption_opacity.setSingleStep(0.05)
        self.caption_opacity.setDecimals(2)
        self.caption_opacity.setValue(value.caption_opacity)
        layout.addWidget(field("Widget opacity", self.caption_opacity))
        self.caption_width = QSpinBox()
        self.caption_width.setRange(300, 800)
        self.caption_width.setSingleStep(20)
        self.caption_width.setSuffix(" px")
        self.caption_width.setValue(value.caption_width)
        layout.addWidget(field("Expanded caption width", self.caption_width))
        self.caption_position = QComboBox()
        self.caption_position.addItem("Bottom of primary screen", "bottom")
        self.caption_position.addItem("Top of primary screen", "top")
        self.caption_position.setCurrentIndex(self.caption_position.findData(value.caption_position))
        layout.addWidget(field("Default position", self.caption_position))
        reset_button = QPushButton("Reset widget position")
        reset_button.clicked.connect(self._request_position_reset)
        layout.addWidget(reset_button)
        layout.addWidget(QLabel("Global shortcuts"))
        self.shortcuts_enabled = ToggleSwitch("Enable global shortcuts")
        self.shortcuts_enabled.setChecked(value.shortcuts_enabled)
        layout.addWidget(self.shortcuts_enabled)
        labels = ("Start / stop", "Pause / resume", "Expand / collapse captions", "Open TalkBuddy", "Emergency stop", "Show / hide widget")
        self.shortcut_inputs: list[QLineEdit] = []
        for label, shortcut in zip(labels, value.shortcuts):
            entry = QLineEdit(shortcut)
            entry.setAccessibleName(f"{label} shortcut")
            self.shortcut_inputs.append(entry)
            layout.addWidget(field(label, entry))
        self.shortcuts_enabled.toggled.connect(
            lambda enabled: [entry.setEnabled(enabled) for entry in self.shortcut_inputs])
        for entry in self.shortcut_inputs:
            entry.setEnabled(value.shortcuts_enabled)
        layout.addWidget(muted("Shortcuts use Windows RegisterHotKey. Start needs a configured, signed-in session and a prior explicit Start in this app run."))
        layout.addWidget(QLabel("Meeting and media detection"))
        self.detection_enabled = ToggleSwitch("Enable local activity detection")
        self.detection_enabled.setChecked(value.detection_enabled)
        layout.addWidget(self.detection_enabled)
        self.meeting_suggestions = ToggleSwitch("Suggest for possible meetings")
        self.meeting_suggestions.setChecked(value.meeting_suggestions)
        layout.addWidget(self.meeting_suggestions)
        self.media_suggestions = ToggleSwitch("Suggest for possible media")
        self.media_suggestions.setChecked(value.media_suggestions)
        layout.addWidget(self.media_suggestions)
        self.detection_apps: dict[str, ToggleSwitch] = {}
        for app in SUPPORTED_APPS:
            toggle = ToggleSwitch(NAMES[app])
            toggle.setChecked(app in value.detection_apps)
            self.detection_apps[app] = toggle
            layout.addWidget(toggle)
        self.detection_cooldown = QSpinBox()
        self.detection_cooldown.setRange(30, 3600)
        self.detection_cooldown.setSuffix(" seconds")
        self.detection_cooldown.setValue(value.detection_cooldown_seconds)
        layout.addWidget(field("Suggestion cooldown", self.detection_cooldown))
        self.default_target = QComboBox()
        for language in load_language_registry():
            if language.api_enabled:
                self.default_target.addItem(language.name, language.code)
        self.default_target.setCurrentIndex(max(0, self.default_target.findData(value.target)))
        self.default_target.setEnabled(not session_active)
        layout.addWidget(field("Default target language", self.default_target))
        self.default_source = QComboBox()
        self.default_source.addItem("Microphone", "microphone")
        self.default_source.addItem("System audio", "system")
        self.default_source.setCurrentIndex(max(0, self.default_source.findData(value.audio_source)))
        self.default_source.setEnabled(not session_active)
        layout.addWidget(field("Default audio source", self.default_source))
        if session_active:
            layout.addWidget(muted("Stop interpretation before changing default language or capture source."))
        layout.addWidget(muted("Detection uses local process and foreground-window hints. It does not confirm playback or start recording."))
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel)
        buttons.accepted.connect(self.accept_settings)
        buttons.rejected.connect(self.reject)
        outer.addWidget(buttons)

    def _request_position_reset(self) -> None:
        self.reset_position_requested = True

    def accept_settings(self) -> None:
        try:
            server = server_origin(self.server.text().strip())
            self.value = replace(self.value, server=server, theme=str(self.theme.currentData()),
                                 minimize_to_tray=self.minimize.isChecked(),
                                 floating_enabled=self.floating_enabled.isChecked(),
                                 always_on_top=self.always_on_top.isChecked(),
                                 caption_mode=str(self.caption_mode.currentData()),
                                 caption_font_size=self.caption_font_size.value(),
                                 caption_opacity=self.caption_opacity.value(),
                                 caption_width=self.caption_width.value(),
                                 caption_position=str(self.caption_position.currentData()),
                                 widget_x=None if self.reset_position_requested else self.value.widget_x,
                                 widget_y=None if self.reset_position_requested else self.value.widget_y,
                                 shortcuts_enabled=self.shortcuts_enabled.isChecked(),
                                 shortcuts=tuple(entry.text().strip() for entry in self.shortcut_inputs),
                                 detection_enabled=self.detection_enabled.isChecked(),
                                 meeting_suggestions=self.meeting_suggestions.isChecked(),
                                 media_suggestions=self.media_suggestions.isChecked(),
                                 detection_apps=tuple(app for app in SUPPORTED_APPS if self.detection_apps[app].isChecked()),
                                 detection_cooldown_seconds=self.detection_cooldown.value(),
                                 target=str(self.default_target.currentData()),
                                 audio_source=str(self.default_source.currentData())).validated()
        except (ValueError, LiveClientError) as exc:
            QMessageBox.warning(self, "Invalid settings", str(exc))
            return
        self.accept()


class CompanionWindow(QMainWindow):
    def __init__(self, application: QApplication) -> None:
        super().__init__()
        self.application = application
        self.store = QSettings("TalkBuddy", "DesktopCompanion")
        self.settings = CompanionSettings.from_store(self.store)
        self.auth = DesktopAuth()
        self.backend = BackendConnectionFactory(self.auth)
        self.session = SessionController()
        self.devices: DeviceSnapshot | None = None
        self.loopbacks: tuple[LoopbackEndpoint, ...] = ()
        self.live_worker: LiveWorker | None = None
        self._session_started_at: float | None = None
        self._email = ""
        self._pairing_dialog: PairingDialog | None = None
        self._threads: list[TaskThread] = []
        self._callbacks: dict[TaskThread, tuple[Callable[[Any], None], Callable[[str], None]]] = {}
        self._refreshing = False
        self._quitting = False
        self._logout_started = False
        self._pending_logout = False
        self._pending_quit = False
        self._shortcut_start_armed = False
        self._shortcut_authorized_selection: tuple[Any, ...] | None = None
        self.hotkeys: HotkeyManager | None = None
        self.web_control: DesktopWebControl | None = None
        self.setWindowIcon(app_icon())
        self.setWindowTitle("TalkBuddy Desktop")
        self.resize(560, 730)
        self.setMinimumSize(410, 580)
        self._build()
        self.application.setStyleSheet(stylesheet(self.settings.theme))
        self.tray = CompanionTray(open_window=self.open_window, open_settings=self.open_settings,
                                  start_session=self.start_session, pause_session=self.pause_session,
                                  resume_session=self.resume_session, stop_session=self.stop_session,
                                  quit_app=self.request_quit)
        if QSystemTrayIcon.isSystemTrayAvailable():
            self.tray.show()
        self.floating = FloatingCaptions(
            self.settings, start=self.start_session, pause_resume=self.toggle_pause,
            stop=self.stop_session, open_main=self.open_window, copy=self.copy_captions,
            clear=self.clear_captions, moved=self._floating_moved,
            open_settings=self.open_settings, source_changed=self._floating_source_changed,
            target_changed=self._floating_target_changed,
        )
        self.floating.set_languages(
            [(self.target.itemText(index), str(self.target.itemData(index)))
             for index in range(self.target.count())],
            str(self.audio_source.currentData()), str(self.target.currentData()))
        self.activity_policy = SuggestionPolicy(self.settings.detection_cooldown_seconds)
        self.activity_provider: WindowsActivityProvider | None = None
        self._detection_pending = False
        self._last_suggested_app: str | None = None
        self._activity_absent_polls = 0
        self._notice_app: str | None = None
        self.activity_notice = ActivityNotice(
            start=self._notice_start, stop=self.stop_session, dismiss=self._notice_dismiss,
            settings=self.open_settings,
        )
        self.activity_notice.apply_theme(self.settings.theme)
        self._activity_timer = QTimer(self)
        self._activity_timer.setInterval(6000)
        self._activity_timer.timeout.connect(self._poll_activity)
        self._configure_detection()
        self._initialize_hotkeys()
        self._duration_timer = QTimer(self)
        self._duration_timer.timeout.connect(self._update_duration)
        self._duration_timer.start(1000)
        self.refresh_devices()

    def _build(self) -> None:
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.Shape.NoFrame)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setCentralWidget(scroll)
        root = QWidget()
        scroll.setWidget(root)
        page = QVBoxLayout(root)
        page.setContentsMargins(22, 20, 22, 20)
        page.setSpacing(15)
        heading = QLabel("TalkBuddy")
        heading.setObjectName("heading")
        page.addWidget(heading)
        page.addWidget(muted("Local interpretation begins only when you press Start. Audio is not saved."))

        account_card, account = card()
        account.addWidget(QLabel("Account and backend"))
        self.connection_status = muted("Signed out · no backend connection")
        account.addWidget(self.connection_status)
        self.email = QLineEdit()
        self.email.setPlaceholderText("Email address")
        self.email.setAccessibleName("Email address")
        self.password = QLineEdit()
        self.password.setPlaceholderText("Password")
        self.password.setAccessibleName("Password")
        self.password.setEchoMode(QLineEdit.EchoMode.Password)
        account.addWidget(self.email)
        account.addWidget(self.password)
        account_buttons = QHBoxLayout()
        self.login_button = QPushButton("Sign in")
        self.login_button.clicked.connect(self.sign_in)
        self.logout_button = QPushButton("Sign out")
        self.logout_button.setEnabled(False)
        self.logout_button.clicked.connect(self.sign_out)
        account_buttons.addWidget(self.login_button)
        account_buttons.addWidget(self.logout_button)
        account.addLayout(account_buttons)
        page.addWidget(account_card)

        config_card, config = card()
        config.addWidget(QLabel("Interpretation setup"))
        self.source = QComboBox()
        self.source.addItem("Detect automatically", "auto")
        self.target = QComboBox()
        for language in load_language_registry():
            if language.api_enabled:
                self.source.addItem(f"{language.name} · {language.native}", language.code)
                self.target.addItem(f"{language.name} · {language.native}", language.code)
        for combo in (self.source, self.target):
            combo.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
            combo.setMinimumContentsLength(12)
        self.source.setCurrentIndex(max(0, self.source.findData(self.settings.source)))
        self.target.setCurrentIndex(max(0, self.target.findData(self.settings.target)))
        self.source.currentIndexChanged.connect(self._language_changed)
        self.target.currentIndexChanged.connect(self._language_changed)
        config.addWidget(field("Source language", self.source))
        config.addWidget(field("Target language", self.target))
        self.audio_source = QComboBox()
        self.audio_source.addItem("Microphone", "microphone")
        self.audio_source.addItem("System audio (WASAPI loopback)", "system")
        self.audio_source.setCurrentIndex(max(0, self.audio_source.findData(self.settings.audio_source)))
        self.audio_source.currentIndexChanged.connect(self._source_changed)
        config.addWidget(field("Audio source", self.audio_source))
        self.microphone = QComboBox()
        self.microphone.addItem("Refreshing microphones…", None)
        self.microphone.currentIndexChanged.connect(self._device_changed)
        config.addWidget(field("Microphone device", self.microphone))
        self.loopback_device = QComboBox()
        self.loopback_device.addItem("Checking loopback endpoints…", None)
        self.loopback_device.currentIndexChanged.connect(self._device_changed)
        config.addWidget(field("System playback endpoint", self.loopback_device))
        self.output = QComboBox()
        self.output.addItem("No playback output selected", None)
        self.output.currentIndexChanged.connect(self._device_changed)
        for combo in (self.microphone, self.loopback_device, self.output):
            combo.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
            combo.setMinimumContentsLength(12)
        config.addWidget(field("Optional local speech output", self.output))
        config.addWidget(muted("Use headphones in microphone mode to reduce feedback. System audio is captions-only; endpoint loopback may contain sound from multiple applications."))
        self.refresh_button = QPushButton("Refresh devices")
        self.refresh_button.clicked.connect(self.refresh_devices)
        config.addWidget(self.refresh_button, alignment=Qt.AlignmentFlag.AlignLeft)
        page.addWidget(config_card)

        controls_card, controls = card()
        controls.addWidget(QLabel("Session"))
        self.session_status = muted("Idle · microphone off")
        controls.addWidget(self.session_status)
        actions = QHBoxLayout()
        secondary_actions = QHBoxLayout()
        self.start_button = QPushButton("Start interpretation")
        self.start_button.setObjectName("primary")
        self.start_button.setEnabled(False)
        self.start_button.clicked.connect(self.start_session)
        self.pause_button = QPushButton("Pause")
        self.pause_button.setEnabled(False)
        self.pause_button.clicked.connect(self.pause_session)
        self.resume_button = QPushButton("Resume")
        self.resume_button.setEnabled(False)
        self.resume_button.clicked.connect(self.resume_session)
        self.stop_button = QPushButton("Stop")
        self.stop_button.setEnabled(False)
        self.stop_button.clicked.connect(self.stop_session)
        actions.addWidget(self.start_button)
        actions.addWidget(self.stop_button)
        secondary_actions.addWidget(self.pause_button)
        secondary_actions.addWidget(self.resume_button)
        controls.addLayout(actions)
        controls.addLayout(secondary_actions)
        self.duration = muted("Duration: 00:00 · Captured: 0 · Discarded: 0")
        controls.addWidget(self.duration)
        self.performance = muted("Last phrase latency: unavailable")
        controls.addWidget(self.performance)
        self.level = QProgressBar()
        self.level.setRange(0, 100)
        self.level.setValue(0)
        self.level.setTextVisible(False)
        self.level.setAccessibleName("Captured audio activity")
        controls.addWidget(self.level)
        page.addWidget(controls_card)
        captions_card, captions = card()
        captions.addWidget(QLabel("Finalized captions"))
        self.original_captions = QPlainTextEdit()
        self.original_captions.setReadOnly(True)
        self.original_captions.setMaximumBlockCount(100)
        self.original_captions.setPlaceholderText("Original speech appears here after a phrase ends.")
        self.translated_captions = QPlainTextEdit()
        self.translated_captions.setReadOnly(True)
        self.translated_captions.setMaximumBlockCount(100)
        self.translated_captions.setPlaceholderText("Translated captions appear here.")
        captions.addWidget(field("Original speech", self.original_captions))
        captions.addWidget(field("Translated speech", self.translated_captions))
        caption_actions = QHBoxLayout()
        copy_button = QPushButton("Copy captions")
        copy_button.clicked.connect(self.copy_captions)
        clear_button = QPushButton("Clear captions")
        clear_button.clicked.connect(self.clear_captions)
        caption_actions.addWidget(copy_button)
        caption_actions.addWidget(clear_button)
        captions.addLayout(caption_actions)
        page.addWidget(captions_card)
        self.message = muted("Select Settings to change theme or backend origin.")
        page.addWidget(self.message)
        settings_button = QPushButton("Settings")
        settings_button.clicked.connect(self.open_settings)
        page.addWidget(settings_button, alignment=Qt.AlignmentFlag.AlignLeft)
        widget_button = QPushButton("Show floating captions")
        widget_button.clicked.connect(self.show_floating)
        page.addWidget(widget_button, alignment=Qt.AlignmentFlag.AlignLeft)
        page.addStretch(1)
        self._source_changed()

    def _initialize_hotkeys(self) -> None:
        if os.name != "nt" or self.application.platformName() != "windows":
            return
        try:
            self.hotkeys = HotkeyManager({
                "toggle_session": self._shortcut_toggle_session,
                "pause_resume": self.toggle_pause,
                "toggle_captions": self._shortcut_toggle_captions,
                "open_window": self.open_window,
                "emergency_stop": self.stop_session,
                "toggle_widget": self._shortcut_toggle_widget,
            })
            self.application.installNativeEventFilter(self.hotkeys)
            self.hotkeys.apply(self.settings.shortcuts_enabled, self.settings.shortcuts)
        except HotkeyError as exc:
            self.message.setText(f"Global shortcut unavailable: {exc}")

    def _shortcut_toggle_session(self) -> None:
        if self.live_worker is not None:
            self.stop_session()
        elif self._shortcut_start_armed and self._ready_to_start():
            self.start_session(via_shortcut=True)
        else:
            self.message.setText("Open TalkBuddy and press Start once before using the start shortcut in this app run.")

    def _shortcut_toggle_captions(self) -> None:
        if self.settings.floating_enabled:
            self.floating.toggle_captions()

    def _shortcut_toggle_widget(self) -> None:
        if not self.settings.floating_enabled:
            return
        if self.floating.isVisible():
            if self.session.capture_active and not self.tray.isVisible():
                self.message.setText("Keep the floating recording indicator visible while the system tray is unavailable.")
                return
            self.floating.hide()  # The tray still indicates an active capture session.
        else:
            self.show_floating()

    def toggle_pause(self) -> None:
        if self.session.state == SessionState.PAUSED:
            self.resume_session()
        else:
            self.pause_session()

    def show_floating(self) -> None:
        if not self.auth.signed_in:
            self.message.setText("Connect TalkBuddy Desktop before showing floating captions.")
            return
        if not self.settings.floating_enabled:
            self.settings = replace(self.settings, floating_enabled=True)
            self.settings.save(self.store)
        if self.settings.widget_x is None:
            self.floating.place_on_active_monitor()
        self.floating.show()
        self.floating.ensure_visible()
        self._sync_floating()

    def _floating_moved(self, x: int, y: int) -> None:
        self.settings = replace(self.settings, widget_x=x, widget_y=y)
        self.settings.save(self.store)

    def _floating_source_changed(self, value: str) -> None:
        if self.live_worker is None:
            index = self.audio_source.findData(value)
            if index >= 0:
                self.audio_source.setCurrentIndex(index)

    def _floating_target_changed(self, value: str) -> None:
        if self.live_worker is None:
            index = self.target.findData(value)
            if index >= 0:
                self.target.setCurrentIndex(index)

    def _sync_floating(self) -> None:
        if not hasattr(self, "floating"):
            return
        if self.session.capture_active and self.auth.signed_in and self.settings.floating_enabled:
            if not self.floating.isVisible():
                if self.settings.widget_x is None:
                    self.floating.place_on_active_monitor()
                self.floating.show()
                self.floating.ensure_visible()
        self.floating.set_session(self.session.state, capture_active=self.session.capture_active,
                                  can_start=self._ready_to_start())
        self.floating.set_languages(
            [(self.target.itemText(index), str(self.target.itemData(index)))
             for index in range(self.target.count())],
            str(self.audio_source.currentData()), str(self.target.currentData()))

    def _configure_detection(self) -> None:
        self._activity_timer.stop()
        self.activity_notice.hide()
        self.activity_policy = SuggestionPolicy(self.settings.detection_cooldown_seconds)
        self._last_suggested_app = None
        self._activity_absent_polls = 0
        if not self.settings.detection_enabled or self._quitting:
            self.activity_provider = None
            return
        try:
            self.activity_provider = WindowsActivityProvider()
        except (OSError, AttributeError):
            self.activity_provider = None
            self.message.setText("Local activity detection is unavailable on this Windows installation.")
            return
        self._activity_timer.start()

    def _poll_activity(self) -> None:
        if (self._quitting or self._detection_pending or self.activity_provider is None
                or len(self._threads) >= 2):
            return
        self._detection_pending = self._run(self.activity_provider.observe, self._activity_observed,
                                            failure=self._activity_failed)

    def _activity_failed(self, _message: str) -> None:
        self._detection_pending = False
        self._activity_timer.stop()
        self.activity_notice.hide()
        self.message.setText("Local activity detection stopped because Windows activity information is unavailable.")

    def _activity_observed(self, observation: Observation) -> None:
        self._detection_pending = False
        if self._quitting or not self.settings.detection_enabled:
            return
        activity = classify(observation)
        active = self.live_worker is not None
        suggestion = self.activity_policy.consider(
            activity, enabled=True, meeting=self.settings.meeting_suggestions,
            media=self.settings.media_suggestions, allowed_apps=frozenset(self.settings.detection_apps),
            session_active=active,
        )
        if suggestion is not None:
            self._notice_app = suggestion.application
            self._last_suggested_app = suggestion.application
            self._activity_absent_polls = 0
            self.activity_notice.show_activity(
                suggestion, source=self.source.currentText(), target=self.target.currentText(),
                audio_source="System audio" if self.audio_source.currentData() == "system" else "Microphone",
                can_start=self._ready_to_start(),
            )
        elif self._last_suggested_app and (not activity.suggestible or activity.application != self._last_suggested_app):
            self._activity_absent_polls += 1
            if self._activity_absent_polls >= 2:
                self._last_suggested_app = None
                self._activity_absent_polls = 0
                if active and not self.activity_notice.isVisible():
                    self._notice_app = None
                    self.activity_notice.show_stop_reminder()
        elif activity.application == self._last_suggested_app:
            self._activity_absent_polls = 0

    def _notice_dismiss(self) -> None:
        if self._notice_app:
            self.activity_policy.dismiss(self._notice_app)
        self._notice_app = None

    def _notice_start(self) -> None:
        self._notice_app = None
        if self.live_worker is not None:
            return
        if not self.auth.signed_in:
            self.open_window()
            self.message.setText("Sign in before starting interpretation.")
            return
        try:
            language_code(str(self.target.currentData()))
        except LiveClientError:
            self.open_window()
            self.message.setText("Select a supported target language before starting interpretation.")
            return
        if not self._ready_to_start():
            self.open_window()
            self.message.setText("Select an available audio source before starting interpretation.")
            return
        self.start_session()
        if self.live_worker is not None and self.settings.floating_enabled:
            self.show_floating()

    def _run(self, task: Callable[[], Any], success: Callable[[Any], None], *,
             failure: Callable[[str], None] | None = None, allow_quit: bool = False) -> bool:
        if self._quitting and not allow_quit:
            return False
        if len(self._threads) >= 2:
            self.message.setText("Another operation is in progress. Please wait.")
            return False
        worker = TaskThread(task)
        self._threads.append(worker)
        self._callbacks[worker] = (success, failure or self._operation_failed)
        worker.succeeded.connect(self._task_succeeded)
        worker.failed.connect(self._task_failed)
        worker.finished.connect(self._thread_done)
        worker.start()
        return True

    @Slot(object)
    def _task_succeeded(self, value: Any) -> None:
        worker = self.sender()
        if isinstance(worker, TaskThread) and worker in self._callbacks:
            self._callbacks[worker][0](value)

    @Slot(str)
    def _task_failed(self, message: str) -> None:
        worker = self.sender()
        if isinstance(worker, TaskThread) and worker in self._callbacks:
            self._callbacks[worker][1](message)

    def _operation_failed(self, message: str) -> None:
        if not self._quitting:
            self.message.setText(message)
        self._update_auth_display()

    @Slot()
    def _thread_done(self) -> None:
        worker = self.sender()
        if not isinstance(worker, TaskThread):
            return
        self._callbacks.pop(worker, None)
        if worker in self._threads:
            self._threads.remove(worker)
        worker.deleteLater()
        if self._quitting and not self._threads and self.live_worker is None:
            self._finish_quit()

    def _update_auth_display(self) -> None:
        signed_in = self.auth.signed_in
        self.connection_status.setText(
            f"Sign-in accepted for {self._email} · no active WebSocket" if signed_in else
            "Signed out · no backend connection"
        )
        self.login_button.setEnabled(not signed_in and not self._quitting)
        self.logout_button.setEnabled(signed_in and not self._quitting)
        self.email.setEnabled(not signed_in)
        self.password.setEnabled(not signed_in)
        self._update_controls()

    def sign_in(self) -> None:
        if self.auth.signed_in or self._quitting:
            return
        email, password = self.email.text().strip(), self.password.text()
        self.password.clear()
        self.login_button.setEnabled(False)
        self.connection_status.setText("Connecting to backend…")
        self._run(lambda: self.auth.sign_in(self.settings.server, email, password),
                  lambda _: self._signed_in(email))

    def _signed_in(self, email: str) -> None:
        self._email = email
        self.message.setText("Signed in. Select an audio source and press Start to begin interpretation.")
        self._update_auth_display()
        self._start_web_control()

    def connect_from_website(self, server: str) -> None:
        """Prompt for browser-displayed code; no credential enters the protocol URI."""
        if self._quitting:
            return
        if self.auth.signed_in:
            self.open_window()
            self.message.setText("TalkBuddy Desktop is already signed in. Sign out here before pairing a different website account.")
            return
        if self._pairing_dialog is not None and self._pairing_dialog.isVisible():
            if self._pairing_dialog.server != server:
                self._pairing_dialog.error.setText(
                    "Another website pairing is open. Finish or cancel it before connecting elsewhere.")
            self._pairing_dialog.raise_()
            self._pairing_dialog.activateWindow()
            return
        self.settings = replace(self.settings, server=server).validated()
        dialog = PairingDialog(server, lambda code: self._exchange_pairing_code(server, code))
        self._pairing_dialog = dialog
        def finished(result: int) -> None:
            if result != QDialog.DialogCode.Accepted and dialog._busy:
                self.auth.sign_out()  # Invalidate an in-flight code exchange.
            if self._pairing_dialog is dialog:
                self._pairing_dialog = None
        dialog.finished.connect(finished)
        dialog.finished.connect(dialog.deleteLater)
        dialog.show()
        dialog.raise_()
        dialog.activateWindow()

    def _exchange_pairing_code(self, server: str, code: str) -> None:
        dialog = self._pairing_dialog
        if dialog is None:
            return

        def succeeded(account: str) -> None:
            if self._pairing_dialog is not dialog:
                self.auth.sign_out()
                return
            dialog.code.clear()
            dialog.accept()
            self._signed_in(account)

        def failed(message: str) -> None:
            if self._pairing_dialog is dialog:
                dialog.failed(message)

        if not self._run(lambda: self.auth.sign_in_with_code(server, code), succeeded,
                         failure=failed):
            dialog.failed("Desktop is busy. Try Connect again.")

    def _start_web_control(self) -> None:
        if self.web_control is not None or self._quitting:
            return
        try:
            session_cookie, csrf_cookie = self.auth.control_credentials(self.settings.server)
        except LiveClientError as exc:
            self.message.setText(str(exc))
            return
        worker = DesktopWebControl(self.settings.server, session_cookie, csrf_cookie)
        worker.command.connect(self._web_command)
        worker.unavailable.connect(self._web_control_unavailable)
        worker.authentication_lost.connect(self._web_control_authentication_lost)
        worker.finished.connect(self._web_control_finished)
        self.web_control = worker
        worker.update_status(self.session.state.value, str(self.audio_source.currentData()),
                             str(self.target.currentData()), self.session.capture_active,
                             str(self.source.currentData()))
        worker.start()

    @Slot(object)
    def _web_command(self, command: object) -> None:
        worker = self.web_control
        if worker is None or not isinstance(command, dict):
            return
        command_id = command.get("id")
        try:
            if self._quitting or not self.auth.signed_in:
                return
            action = command.get("action")
            if action == "start":
                source, target = command.get("source"), command.get("target")
                source_language = command.get("source_language") or "auto"
                if source not in {"microphone", "system"} or not isinstance(target, str):
                    return
                try:
                    language_code(target)
                    language_code(source_language, allow_auto=True)
                except LiveClientError:
                    return
                if self.live_worker is not None:
                    return
                source_index, target_index = self.audio_source.findData(source), self.target.findData(target)
                language_index = self.source.findData(source_language)
                if source_index < 0 or target_index < 0 or language_index < 0:
                    return
                self.audio_source.setCurrentIndex(source_index)
                self.source.setCurrentIndex(language_index)
                self.target.setCurrentIndex(target_index)
                if not self._ready_to_start():
                    self.open_window()
                    self.message.setText("Select an available audio device in TalkBuddy Desktop, then try again.")
                    return
                if source == "microphone":
                    answer = QMessageBox.question(
                        self, "Start native microphone interpretation?",
                        "TalkBuddy Desktop will capture the selected microphone and send finalized speech to the configured AI provider. Continue?",
                        QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                        QMessageBox.StandardButton.No)
                    if answer != QMessageBox.StandardButton.Yes:
                        return
                # System audio retains its existing endpoint-scope consent prompt.
                self.start_session()
                if self.live_worker is not None:
                    self.show_floating()
            elif action == "pause":
                self.pause_session()
            elif action == "resume":
                self.resume_session()
            elif action == "stop":
                self.stop_session()
            elif action == "expand" and self.settings.floating_enabled:
                self.show_floating()
                if self.floating.mode != "expanded":
                    self.floating.toggle_captions()
        except Exception:
            self.message.setText("Desktop request could not be applied. Check authentication and selected audio devices.")
        finally:
            if isinstance(command_id, str):
                worker.acknowledge(command_id)

    @Slot(str)
    def _web_control_unavailable(self, message: str) -> None:
        if not self._quitting:
            self.message.setText(message)
            if self.tray.isVisible():
                self.tray.showMessage("TalkBuddy connection failed", message,
                                      QSystemTrayIcon.MessageIcon.Warning, 5000)
            else:
                self.open_window()

    @Slot()
    def _web_control_authentication_lost(self) -> None:
        if self._quitting:
            return
        # The parent browser session may have been revoked. Stop capture now;
        # finish sign-out after both workers have terminated.
        self._pending_logout = True
        self.stop_session()
        if self.web_control is None and self.live_worker is None:
            self.sign_out()

    @Slot()
    def _web_control_finished(self) -> None:
        worker = self.sender()
        if worker is self.web_control:
            self.web_control = None
        if isinstance(worker, DesktopWebControl):
            worker.deleteLater()

        if self._pending_logout and not self._quitting and self.live_worker is None:
            self.sign_out()
        elif self._quitting and self.live_worker is None and not self._threads:
            self._finish_quit()

    def _stop_web_control(self) -> bool:
        if self.web_control is not None:
            worker = self.web_control
            worker.request_stop()
            if not worker.wait(5500):
                return False
            self.web_control = None
        return True

    def sign_out(self) -> None:
        if not self.auth.signed_in:
            return
        self._shortcut_start_armed = False
        self.activity_notice.hide()
        self._shortcut_authorized_selection = None
        if self.live_worker is not None:
            self._pending_logout = True
            self.stop_session()
            return
        if not self._stop_web_control():
            self._pending_logout = True
            return
        self.logout_button.setEnabled(False)
        self.connection_status.setText("Signing out…")
        self._run(self.auth.sign_out, lambda _: self._signed_out())

    def _signed_out(self) -> None:
        self._email = ""
        self.floating.hide()
        self._pending_logout = False
        self._shortcut_start_armed = False
        self._shortcut_authorized_selection = None
        self.clear_captions()
        self.message.setText("Signed out; in-memory session cookie cleared.")
        self._update_auth_display()

    def refresh_devices(self) -> None:
        if self._refreshing or self._quitting:
            return
        self._refreshing = True
        self.refresh_button.setEnabled(False)
        self.message.setText("Checking available audio devices…")
        if not self._run(discover_devices, self._devices_loaded, failure=self._devices_failed):
            self._refreshing = False
            self.refresh_button.setEnabled(True)

    def _devices_failed(self, message: str) -> None:
        self._refreshing = False
        self.refresh_button.setEnabled(True)
        self._operation_failed(message)

    def _devices_loaded(self, snapshot: DeviceSnapshot) -> None:
        self._refreshing = False
        self.refresh_button.setEnabled(True)
        self.devices = snapshot
        previous_mic = self.settings.microphone_index
        previous_output = self.settings.output_index
        for combo in (self.microphone, self.output):
            combo.blockSignals(True)
            combo.clear()
        self.microphone.addItem("Choose a physical microphone", None)
        for device in snapshot.inputs:
            label = device_label(device, default=device.index == snapshot.default_input_index)
            self.microphone.addItem(label, device.index)
            self.microphone.setItemData(self.microphone.count() - 1, label, Qt.ItemDataRole.ToolTipRole)
        self.output.addItem("No playback output selected", None)
        for device in snapshot.outputs:
            label = device_label(device, default=device.index == snapshot.default_output_index)
            self.output.addItem(label, device.index)
            self.output.setItemData(self.output.count() - 1, label, Qt.ItemDataRole.ToolTipRole)
        mic_index = self.microphone.findData(previous_mic)
        out_index = self.output.findData(previous_output)
        if previous_mic is None and snapshot.default_input_index is not None:
            mic_index = self.microphone.findData(snapshot.default_input_index)
        self.microphone.setCurrentIndex(max(0, mic_index))
        self.output.setCurrentIndex(max(0, out_index))
        for combo in (self.microphone, self.output):
            combo.blockSignals(False)
        self._device_changed()
        self.message.setText(f"Found {len(snapshot.inputs)} input and {len(snapshot.outputs)} output devices. No recording started.")
        self._run(list_loopback_endpoints, self._loopbacks_loaded,
                  failure=lambda _: self._loopbacks_failed())

    def _loopbacks_loaded(self, endpoints: tuple[LoopbackEndpoint, ...]) -> None:
        self.loopbacks = endpoints
        self.loopback_device.blockSignals(True)
        self.loopback_device.clear()
        self.loopback_device.addItem("Default Windows playback endpoint", None)
        for endpoint in endpoints:
            label = f"{endpoint.name} · {endpoint.sample_rate} Hz · #{endpoint.index}"
            self.loopback_device.addItem(label, endpoint.index)
            self.loopback_device.setItemData(self.loopback_device.count() - 1, label, Qt.ItemDataRole.ToolTipRole)
        self.loopback_device.blockSignals(False)
        self._source_changed()

    def _loopbacks_failed(self) -> None:
        self.loopbacks = ()
        self.loopback_device.clear()
        self.loopback_device.addItem("WASAPI loopback unavailable", None)
        self._source_changed()

    def _device_changed(self) -> None:
        self._refresh_shortcut_authorization()
        self.settings = replace(self.settings, microphone_index=self.microphone.currentData(),
                                output_index=self.output.currentData())
        self._update_controls()

    def _source_changed(self) -> None:
        self._refresh_shortcut_authorization()
        system = self.audio_source.currentData() == "system"
        active = self.live_worker is not None
        self.microphone.setEnabled(not system and not active)
        self.loopback_device.setEnabled(system and bool(self.loopbacks) and not active)
        self.output.setEnabled(not system and not active)
        self._update_controls()

    def _source_selection(self) -> tuple[Any, ...]:
        return (self.audio_source.currentData(), self.microphone.currentData(),
                self.loopback_device.currentData(), self.output.currentData())

    def _refresh_shortcut_authorization(self) -> None:
        if self._shortcut_authorized_selection is not None and self._source_selection() != self._shortcut_authorized_selection:
            self._shortcut_start_armed = False
            self._shortcut_authorized_selection = None

    def _ready_to_start(self) -> bool:
        if not self.auth.signed_in or self.live_worker is not None or self._quitting:
            return False
        if self.audio_source.currentData() == "system":
            try:
                select_loopback(self.loopback_device.currentData(), self.loopbacks)
                return True
            except Exception:
                return False
        try:
            return self.devices is not None and self.devices.microphone(self.microphone.currentData()) is not None
        except Exception:
            return False

    def _update_controls(self) -> None:
        if not hasattr(self, "start_button"):
            return
        active = self.live_worker is not None
        state = self.session.state
        self.start_button.setEnabled(self._ready_to_start())
        self.stop_button.setEnabled(active)
        self.pause_button.setEnabled(active and state in {SessionState.LISTENING, SessionState.PROCESSING})
        self.resume_button.setEnabled(active and state == SessionState.PAUSED)
        self.source.setEnabled(not active)
        self.target.setEnabled(not active)
        self.audio_source.setEnabled(not active)
        self.refresh_button.setEnabled(not active and not self._refreshing)
        if hasattr(self, "tray"):
            self.tray.update_state(state, live_supported=self._ready_to_start() or active)
        self._sync_floating()
        if self.web_control is not None:
            self.web_control.update_status(state.value, str(self.audio_source.currentData()),
                                           str(self.target.currentData()), self.session.capture_active,
                                           str(self.source.currentData()))

    def _language_changed(self) -> None:
        self.settings = replace(self.settings, source=str(self.source.currentData()), target=str(self.target.currentData()))
        self.settings.save(self.store)
        self._sync_floating()
        if self.web_control is not None:
            self.web_control.update_status(self.session.state.value, str(self.audio_source.currentData()),
                                           str(self.target.currentData()), self.session.capture_active,
                                           str(self.source.currentData()))

    def open_settings(self) -> None:
        self.open_window()
        dialog = SettingsDialog(self.settings, signed_in=self.auth.signed_in,
                                session_active=self.live_worker is not None, parent=self)
        if dialog.exec() == QDialog.DialogCode.Accepted:
            previous = self.settings
            proposed = dialog.value
            if self.hotkeys is not None:
                try:
                    self.hotkeys.apply(proposed.shortcuts_enabled, proposed.shortcuts)
                except HotkeyError as exc:
                    QMessageBox.warning(self, "Shortcut unavailable", str(exc))
                    return
            self.settings = proposed
            self.settings.save(self.store)
            self.target.setCurrentIndex(max(0, self.target.findData(self.settings.target)))
            self.audio_source.setCurrentIndex(max(0, self.audio_source.findData(self.settings.audio_source)))
            self.application.setStyleSheet(stylesheet(self.settings.theme))
            self.floating.apply_settings(self.settings)
            self.activity_notice.apply_theme(self.settings.theme)
            self._configure_detection()
            if dialog.reset_position_requested or previous.caption_position != self.settings.caption_position:
                self.floating.reset_position()
            if self.settings.floating_enabled and self.session.capture_active:
                self.floating.show()
            else:
                self.floating.hide()
            self.message.setText("Settings saved.")
            self._update_auth_display()

    def open_window(self) -> None:
        self.showNormal()
        self.raise_()
        self.activateWindow()

    def start_session(self, via_shortcut: bool = False) -> None:
        if via_shortcut and not self._shortcut_start_armed:
            self.message.setText("Press Start in TalkBuddy once before using the global start shortcut.")
            return
        if not self._ready_to_start():
            return
        self.activity_notice.hide()
        system = self.audio_source.currentData() == "system"
        if system:
            answer = QMessageBox.question(
                self, "Share system audio with TalkBuddy?",
                "The selected playback endpoint may contain audio from multiple applications and other participants. "
                "Finalized speech phrases are sent to the configured AI provider. Continue?",
                QMessageBox.StandardButton.Yes | QMessageBox.StandardButton.No,
                QMessageBox.StandardButton.No)
            if answer != QMessageBox.StandardButton.Yes:
                return
        try:
            if system:
                source = LoopbackSource(select_loopback(self.loopback_device.currentData(), self.loopbacks))
                output = None  # loopback is captions-only to avoid digital feedback
            else:
                source = MicrophoneSource(self.devices.microphone(self.microphone.currentData()))
                output_index = self.output.currentData()
                output = self.devices.output(output_index) if output_index is not None else None
                if output is not None and is_virtual_cable_output(output):
                    raise ValueError("Virtual cable playback is unavailable in the companion. Choose headphones or leave output unselected.")
            self.session.start(authenticated=self.auth.signed_in, microphone_selected=True)
            settings = replace(self.settings, source=str(self.source.currentData()), target=str(self.target.currentData()))
            worker = LiveWorker(source, lambda: self.backend.translation(
                settings, synthesize_speech=output is not None), playback_output=output)
            worker.state_changed.connect(self._live_state)
            worker.caption.connect(self._caption_received)
            worker.level_changed.connect(self._level_received)
            worker.warning.connect(self._live_warning)
            worker.counters.connect(self._counters_received)
            worker.timing.connect(self._timing_received)
            worker.finished.connect(self._live_finished)
            self.live_worker = worker
            self._session_started_at = time.monotonic()
            self.session_status.setText("Connecting · audio capture pending")
            self.connection_status.setText("Authenticated WebSocket connecting…")
            self.message.setText("Connecting to authenticated translation WebSocket…")
            self._update_controls()
            worker.start()
            if not via_shortcut:
                self._shortcut_start_armed = True
                self._shortcut_authorized_selection = self._source_selection()
        except Exception as exc:
            self.session.failed()
            self.message.setText(str(exc) if isinstance(exc, (ValueError, SessionTransitionError)) else
                                 "Could not start interpretation. Check selected devices and backend.")
            self._update_controls()

    @Slot(str)
    def _live_state(self, state: str) -> None:
        if self.live_worker is None or self.session.state == SessionState.STOPPING:
            return
        if state == "listening":
            if self.session.state == SessionState.CONNECTING:
                self.session.capture_started()
            elif self.session.state == SessionState.PROCESSING:
                self.session.processing_finished()
            elif self.session.state == SessionState.PAUSED:
                self.session.resume()
        elif state in {"processing", "playing"} and self.session.state == SessionState.LISTENING:
            self.session.processing_started()
        elif state == "paused" and self.session.state in {SessionState.LISTENING, SessionState.PROCESSING}:
            self.session.pause()
        elif state == "disconnected":
            self.session.disconnected()
        elif state == "error":
            self.session.failed()
        self.session_status.setText(f"{state.capitalize()} · {self.audio_source.currentText()}")
        if state in {"listening", "processing", "playing", "paused"}:
            self.connection_status.setText("Authenticated WebSocket active")
        elif state in {"error", "disconnected"}:
            self.connection_status.setText("WebSocket disconnected")
        self.tray.setToolTip(f"TalkBuddy · {state.capitalize()}")
        self.floating.set_stage(state)
        self._update_controls()

    @Slot(str, str, str, str)
    def _caption_received(self, original: str, translated: str, detected: str, target: str) -> None:
        self.original_captions.appendPlainText(f"[{detected}] {original}")
        self.translated_captions.appendPlainText(f"[{target}] {translated}")
        self.floating.add_caption(original, translated, detected, target)

    @Slot(float)
    def _level_received(self, level: float) -> None:
        self.level.setValue(round(level * 100))
        self.floating.set_level(level)

    @Slot(str)
    def _live_warning(self, message: str) -> None:
        self.message.setText(message)

    @Slot(int, int)
    def _counters_received(self, captured: int, dropped: int) -> None:
        self._update_duration(captured, dropped)

    @Slot(object)
    def _timing_received(self, timing: object) -> None:
        if not isinstance(timing, dict):
            return
        labels = (("Capture", "capture_ms"), ("Finalize", "finalize_ms"),
                  ("Queue", "queue_ms"), ("Socket round trip", "socket_roundtrip_ms"),
                  ("STT", "stt_ms"), ("Translate", "translation_ms"),
                  ("TTS", "tts_ms"), ("Caption", "caption_ms"),
                  ("Playback", "playback_ms"))
        parts = [f"{label}: {value:.0f} ms" if isinstance(value, (float, int)) else f"{label}: unavailable"
                 for label, key in labels for value in [timing.get(key)]]
        self.performance.setText("Last phrase: " + " | ".join(parts))

    def _update_duration(self, captured: int | None = None, dropped: int | None = None) -> None:
        if self._session_started_at is None and captured is None:
            return
        seconds = int(time.monotonic() - self._session_started_at) if self._session_started_at else 0
        worker = self.live_worker
        captured = captured if captured is not None else worker.captured if worker else 0
        dropped = dropped if dropped is not None else worker.dropped if worker else 0
        self.duration.setText(f"Duration: {seconds // 60:02}:{seconds % 60:02} · Captured: {captured} · Discarded: {dropped}")
        self.floating.set_duration(f"{seconds // 60:02}:{seconds % 60:02}")

    def copy_captions(self) -> None:
        self.application.clipboard().setText(
            f"Original:\n{self.original_captions.toPlainText()}\n\nTranslated:\n{self.translated_captions.toPlainText()}")

    def clear_captions(self) -> None:
        self.original_captions.clear()
        self.translated_captions.clear()
        self.floating.clear_captions()

    def pause_session(self) -> None:
        if self.live_worker and self.session.state in {SessionState.LISTENING, SessionState.PROCESSING}:
            self.session.pause()
            self.live_worker.pause_capture()
            self._live_state("paused")

    def resume_session(self) -> None:
        if self.live_worker and self.session.state == SessionState.PAUSED:
            self.session.resume()
            self.live_worker.resume_capture()
            self._live_state("listening")

    def stop_session(self) -> None:
        if self.live_worker is not None:
            self.session.stop()
            self.live_worker.request_stop()
            self.session_status.setText("Stopping · releasing audio and network resources")
            self.tray.setToolTip("TalkBuddy · Stopping")
        self._update_controls()

    @Slot()
    def _live_finished(self) -> None:
        worker = self.live_worker
        if worker is None:
            return
        self._update_duration(worker.captured, worker.dropped)
        self._session_started_at = None
        worker.deleteLater()
        self.live_worker = None
        if self.session.state == SessionState.STOPPING:
            self.session.stopped()
            self.session_status.setText("Idle · microphone off")
        elif self.session.state not in {SessionState.ERROR, SessionState.DISCONNECTED}:
            self.session.disconnected()
            self.session_status.setText("Disconnected · capture ended")
        if self.session.state in {SessionState.ERROR, SessionState.DISCONNECTED}:
            self._shortcut_start_armed = False
            self._shortcut_authorized_selection = None
        self.level.setValue(0)
        self.tray.setToolTip("TalkBuddy · Not recording")
        self._update_auth_display()
        self._update_controls()
        if self._pending_logout:
            self.sign_out()
        elif self._quitting and not self._threads:
            self._finish_quit()

    def request_quit(self) -> None:
        if self._quitting:
            return
        self._quitting = True
        if self._pairing_dialog is not None:
            self._pairing_dialog.reject()
        self.stop_session()  # Stop capture before waiting for any control-network timeout.
        self._stop_web_control()
        self._activity_timer.stop()
        self.activity_notice.hide()
        self._shortcut_start_armed = False
        self._shortcut_authorized_selection = None
        if self.hotkeys is not None:
            self.hotkeys.unregister_all()
            self.application.removeNativeEventFilter(self.hotkeys)
            self.hotkeys = None
        self.hide()
        self.floating.hide()
        self._update_auth_display()
        if not self._threads and self.live_worker is None:
            self._finish_quit()

    def _finish_quit(self) -> None:
        if self.live_worker is not None or self.web_control is not None:
            return
        if self.auth.signed_in and not self._logout_started:
            self._logout_started = True
            self._run(self.auth.sign_out, lambda _: None, allow_quit=True)
            return
        self.tray.hide()
        self._duration_timer.stop()
        self.application.quit()

    def closeEvent(self, event: QCloseEvent) -> None:  # type: ignore[override]
        if not self._quitting and self.settings.minimize_to_tray and self.tray.isVisible():
            self.hide()
            status = "Interpretation continues in the tray." if self.live_worker else "Audio capture is off."
            self.tray.showMessage("TalkBuddy is still open", status, QSystemTrayIcon.MessageIcon.Information, 2500)
            event.ignore()
            return
        self.request_quit()
        event.ignore()
