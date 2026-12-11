"""Focus-preserving, content-free activity suggestion for the existing session."""

from __future__ import annotations

from collections.abc import Callable

from PySide6.QtCore import Qt
from PySide6.QtGui import QGuiApplication
from PySide6.QtWidgets import QFrame, QHBoxLayout, QLabel, QPushButton, QVBoxLayout, QWidget

from desktop_companion.activity_detection import Activity, ActivityKind
from desktop_companion.palette import palette_for_theme


NAMES = {"teams": "Microsoft Teams", "zoom": "Zoom", "meet": "Google Meet",
         "youtube": "YouTube", "vlc": "VLC", "media_player": "Windows Media Player",
         "spotify": "Spotify"}


class ActivityNotice(QWidget):
    def __init__(self, *, start: Callable[[], None], stop: Callable[[], None], dismiss: Callable[[], None],
                 settings: Callable[[], None]) -> None:
        super().__init__(None, Qt.WindowType.Tool | Qt.WindowType.FramelessWindowHint |
                         Qt.WindowType.WindowStaysOnTopHint | Qt.WindowType.WindowDoesNotAcceptFocus)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setFixedWidth(360)
        self.setWindowTitle("TalkBuddy activity suggestion")
        self._dismiss = dismiss
        self._start = start
        self._stop = stop
        self._reminder = False
        outer = QVBoxLayout(self)
        outer.setContentsMargins(5, 5, 5, 5)
        panel = QFrame()
        panel.setObjectName("activityPanel")
        outer.addWidget(panel)
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(16, 13, 16, 13)
        header = QHBoxLayout()
        self.heading = QLabel("Possible activity")
        header.addWidget(self.heading)
        header.addStretch()
        self.close_button = QPushButton("×")
        self.close_button.setAccessibleName("Dismiss activity suggestion")
        self.close_button.clicked.connect(self.dismiss)
        header.addWidget(self.close_button)
        layout.addLayout(header)
        self.description = QLabel()
        self.description.setWordWrap(True)
        layout.addWidget(self.description)
        self.languages = QLabel()
        layout.addWidget(self.languages)
        actions = QHBoxLayout()
        self.start_button = QPushButton("Start translation")
        self.start_button.clicked.connect(self._activate)
        self.not_now_button = QPushButton("Not now")
        self.not_now_button.clicked.connect(self.dismiss)
        self.settings_button = QPushButton("Settings")
        self.settings_button.clicked.connect(settings)
        for button in (self.start_button, self.not_now_button, self.settings_button):
            actions.addWidget(button)
        layout.addLayout(actions)
        self.apply_theme("dark")

    def show_activity(self, activity: Activity, *, source: str, target: str,
                      audio_source: str, can_start: bool) -> None:
        self._reminder = False
        self.reset_start_label()
        name = NAMES.get(activity.application or "", "an application")
        self.heading.setText(f"Possible activity · {name}")
        self.description.setText(
            "A meeting-related window may be open. TalkBuddy has not joined or recorded it."
            if activity.kind == ActivityKind.POSSIBLE_MEETING else
            "A media window may be open. Playback has not been confirmed."
        )
        self.languages.setText(f"{source} → {target} · {audio_source}")
        self.start_button.setEnabled(can_start)
        self.start_button.setToolTip("Sign in and select an available audio source first." if not can_start else
                                     "System audio requires a separate consent confirmation." if audio_source == "System audio" else
                                     "Start the selected microphone explicitly.")
        self._place()
        self.show()

    def show_stop_reminder(self) -> None:
        self._reminder = True
        self.heading.setText("Possible activity ended")
        self.description.setText("TalkBuddy is still interpreting. Stop it when you no longer need captions.")
        self.languages.setText("Audio activity was not inspected.")
        self.start_button.setText("Stop interpretation")
        self.start_button.setEnabled(True)
        self._place()
        self.show()

    def reset_start_label(self) -> None:
        self.start_button.setText("Start translation")

    def _activate(self) -> None:
        self.hide()
        if self._reminder:
            self._stop()
        else:
            self._start()

    def dismiss(self) -> None:
        self.hide()
        self._dismiss()

    def apply_theme(self, theme: str) -> None:
        palette = palette_for_theme(theme)
        surface, text, muted, border = palette.card, palette.body, palette.muted, palette.border
        accent = palette.primary
        self.setStyleSheet(f"""
            QFrame#activityPanel {{ background: {surface}; color: {text}; border: 1px solid {border}; border-radius: 14px; font-family: 'Geist', 'Noto Sans Devanagari', 'Noto Sans JP', 'Segoe UI', sans-serif; }}
            QLabel {{ color: {text}; background: transparent; border: 0; }}
            QPushButton {{ color: {text}; background: transparent; border: 1px solid {border}; border-radius: 7px; padding: 5px; }}
            QPushButton:hover {{ border-color: {accent}; }}
            QPushButton:disabled {{ color: {muted}; }}
        """)

    def _place(self) -> None:
        screen = QGuiApplication.primaryScreen()
        if screen is None:
            return
        bounds = screen.availableGeometry()
        self.adjustSize()
        self.move(bounds.right() - self.width() - 20, bounds.bottom() - self.height() - 20)
