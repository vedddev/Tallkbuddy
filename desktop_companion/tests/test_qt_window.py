"""Offscreen checks for the optional Qt shell; no devices or backend are used."""

import os
import time

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")

from PySide6.QtCore import QEvent, QEventLoop, QSettings, QTimer, Qt
from PySide6.QtWidgets import QApplication, QScrollArea

import desktop_companion.window as window_module
from desktop_companion.devices import DeviceSnapshot
from desktop_companion.loopback_capture import LoopbackEndpoint
from desktop_bridge.audio_devices import AudioDevice
from desktop_companion.session import SessionState
from desktop_companion.activity_detection import Observation
from desktop_companion.settings import CompanionSettings
from desktop_companion.theme import stylesheet


@pytest.fixture
def native_window(monkeypatch, tmp_path):
    app = QApplication.instance() or QApplication([])
    monkeypatch.setattr(window_module, "QSettings", lambda *_: QSettings(
        str(tmp_path / "companion.ini"), QSettings.Format.IniFormat))
    monkeypatch.setattr(window_module, "discover_devices", lambda: DeviceSnapshot((), ()))
    monkeypatch.setattr(window_module, "list_loopback_endpoints", lambda: ())
    window = window_module.CompanionWindow(app)
    window.show()
    yield window
    window.request_quit()
    deadline = time.monotonic() + 2
    while window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    assert not window._threads


def test_native_shell_is_idle_and_scrollable(native_window):
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    assert isinstance(native_window.centralWidget(), QScrollArea)
    assert native_window.session.state is SessionState.IDLE
    assert not native_window.start_button.isEnabled()
    assert not native_window.tray.start_action.isEnabled()
    assert not native_window.logout_button.isEnabled()
    assert native_window.microphone.currentData() is None
    assert native_window.connection_status.text().startswith("Signed out")
    assert native_window.centralWidget().horizontalScrollBar().maximum() == 0
    assert not native_window.settings.detection_enabled
    assert not native_window._activity_timer.isActive()
    assert not native_window.floating.isVisible()
    native_window.show_floating()
    assert not native_window.floating.isVisible()


def test_pairing_dialog_survives_hidden_main_window_and_focus_change(native_window):
    window = native_window
    window.hide()
    window.connect_from_website("http://127.0.0.1:8000")
    dialog = window._pairing_dialog
    assert dialog is not None and dialog.isVisible()
    assert dialog.windowFlags() & Qt.WindowType.Window
    assert dialog.parent() is None
    window.application.sendEvent(dialog, QEvent(QEvent.Type.WindowDeactivate))
    assert dialog.isVisible()
    window.connect_from_website("http://127.0.0.1:8000")
    assert window._pairing_dialog is dialog
    window.connect_from_website("https://talkbuddy.example")
    assert window._pairing_dialog is dialog
    assert window.settings.server == "http://127.0.0.1:8000"
    assert "Another website pairing" in dialog.error.text()
    assert dialog.paste_button.text() == "Paste"
    assert dialog.connect_button.text() == "Connect"
    assert dialog.cancel_button.text() == "Cancel"
    dialog.code.setText("short")
    dialog.submit()
    assert "complete code" in dialog.error.text()
    dialog.reject()
    assert window._pairing_dialog is None


def test_cancelled_pairing_cannot_reopen_a_stale_desktop_session(native_window, monkeypatch):
    window = native_window
    captured = {}
    def hold(_task, success, *, failure=None):
        captured["success"] = success
        captured["failure"] = failure
        return True
    monkeypatch.setattr(window, "_run", hold)
    window.connect_from_website("http://127.0.0.1:8000")
    dialog = window._pairing_dialog
    assert dialog is not None
    dialog.code.setText("x" * 43)
    dialog.submit()
    dialog.reject()
    captured["success"]("Demo")
    assert window._pairing_dialog is None
    assert not window.auth.signed_in
    assert not window.floating.isVisible()


def test_floating_selection_sync_and_recording_indicator_without_tray(native_window, monkeypatch):
    target = native_window.target.findData("mr")
    assert target >= 0
    native_window.target.setCurrentIndex(target)
    assert native_window.floating.target_select.currentData() == "mr"
    native_window.floating.source_select.setCurrentIndex(
        native_window.floating.source_select.findData("system"))
    assert native_window.audio_source.currentData() == "system"
    native_window.session.start(authenticated=True, microphone_selected=True)
    native_window.session.capture_started()
    monkeypatch.setattr(type(native_window.auth), "signed_in", property(lambda _: True))
    native_window._sync_floating()
    monkeypatch.setattr(native_window.tray, "isVisible", lambda: False)
    assert native_window.floating.isVisible()
    native_window._shortcut_toggle_widget()
    assert native_window.floating.isVisible()
    assert "recording indicator" in native_window.message.text()
    native_window.session.stopped()


def test_website_start_request_needs_native_consent_and_never_duplicates(native_window, monkeypatch):
    class Control:
        def __init__(self): self.acked = []
        def acknowledge(self, command_id): self.acked.append(command_id)
        def update_status(self, *_args): pass
        def request_stop(self): pass
        def wait(self, _milliseconds): return True
    class Auth:
        signed_in = True
        def sign_out(self): self.signed_in = False
    native_window.auth = Auth()
    microphone = AudioDevice(4, "Physical microphone", 1, 0, 48000)
    native_window.devices = DeviceSnapshot((microphone,), (), 4, None)
    native_window.microphone.addItem("Physical microphone", 4)
    native_window.microphone.setCurrentIndex(native_window.microphone.findData(4))
    control = Control()
    native_window.web_control = control
    prompts = []
    def decline(*_args):
        prompts.append(True)
        return window_module.QMessageBox.StandardButton.No
    monkeypatch.setattr(window_module.QMessageBox, "question", decline)
    native_window._web_command({"id": "request-a", "action": "start", "source": "microphone", "target": "hi"})
    assert prompts == [True]
    assert native_window.live_worker is None
    assert control.acked == ["request-a"]
    native_window.live_worker = object()
    native_window._web_command({"id": "request-b", "action": "start", "source": "microphone", "target": "hi"})
    assert prompts == [True]
    assert control.acked == ["request-a", "request-b"]
    native_window.live_worker = None
    native_window.web_control = None


def test_activity_suggestion_requires_explicit_start_and_auth(native_window):
    from dataclasses import replace
    native_window.settings = replace(native_window.settings, detection_enabled=True)
    hint = Observation(frozenset({"chrome.exe"}), "chrome.exe", "Google Meet - private title")
    native_window._activity_observed(hint)
    assert not native_window.activity_notice.isVisible()
    native_window._activity_observed(hint)
    assert native_window.activity_notice.isVisible()
    assert "Google Meet" in native_window.activity_notice.heading.text()
    assert "private title" not in native_window.activity_notice.description.text()
    assert not native_window.activity_notice.start_button.isEnabled()
    assert native_window.live_worker is None
    native_window._notice_start()
    assert native_window.live_worker is None
    assert "Sign in" in native_window.message.text()
    native_window.activity_notice.not_now_button.click()
    assert not native_window.activity_notice.isVisible()
    native_window.sign_out()
    native_window.request_quit()
    assert not native_window._activity_timer.isActive()


def test_notice_start_reuses_system_consent(native_window, monkeypatch):
    from dataclasses import replace
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    native_window.auth = Auth()
    endpoint = LoopbackEndpoint(7, "Speakers", 48000, 2, True)
    native_window._loopbacks_loaded((endpoint,))
    native_window.audio_source.setCurrentIndex(native_window.audio_source.findData("system"))
    native_window._update_auth_display()
    assert native_window._ready_to_start()
    monkeypatch.setattr(window_module.QMessageBox, "question", lambda *_args: window_module.QMessageBox.StandardButton.No)
    native_window._notice_start()
    assert native_window.live_worker is None
    assert native_window.session.state is SessionState.IDLE
    assert not native_window._shortcut_start_armed


def test_activity_end_offers_stop_reminder_without_stopping(native_window):
    from dataclasses import replace
    native_window.settings = replace(native_window.settings, detection_enabled=True)
    native_window._last_suggested_app = "meet"
    sentinel = object()
    native_window.live_worker = sentinel
    inactive = Observation(frozenset({"teams.exe"}), "teams.exe", "Microsoft Teams")
    native_window._activity_observed(inactive)
    native_window._activity_observed(inactive)
    assert native_window.activity_notice.isVisible()
    assert native_window.activity_notice.start_button.text() == "Stop interpretation"
    assert native_window.live_worker is sentinel  # detection never stops an uncertain session
    native_window.live_worker = None
    native_window.activity_notice.hide()


def test_notice_rejects_invalid_target_even_with_authenticated_account(native_window):
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    native_window.auth = Auth()
    native_window.target.blockSignals(True)
    native_window.target.addItem("Invalid", "bad-code")
    native_window.target.setCurrentIndex(native_window.target.findData("bad-code"))
    native_window.target.blockSignals(False)
    native_window._notice_start()
    assert native_window.live_worker is None
    assert "supported target language" in native_window.message.text()


def test_detection_poll_task_and_quit_cleanup(native_window):
    from dataclasses import replace
    class Provider:
        def observe(self):
            return Observation(frozenset(), "", "")
    native_window.settings = replace(native_window.settings, detection_enabled=True)
    native_window.activity_provider = Provider()
    native_window._activity_timer.start()
    native_window._poll_activity()
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    assert not native_window._detection_pending
    native_window.request_quit()
    assert not native_window._activity_timer.isActive()


def test_logout_hides_suggestion_and_blocks_activation(native_window):
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    native_window.auth = Auth()
    native_window.activity_notice.show_activity(
        window_module.classify(Observation(frozenset({"chrome.exe"}), "chrome.exe", "Google Meet")),
        source="Auto", target="Hindi", audio_source="Microphone", can_start=True)
    assert native_window.activity_notice.isVisible()
    native_window.sign_out()
    assert not native_window.activity_notice.isVisible()
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    native_window._notice_start()
    assert native_window.live_worker is None


def test_background_task_completes_and_quit_cleans_up(native_window):
    app = native_window.application
    observed = []
    assert native_window._run(lambda: "ready", observed.append)
    deadline = time.monotonic() + 2
    while native_window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    assert observed == ["ready"]
    assert not native_window._threads
    native_window.request_quit()
    assert native_window._quitting
    assert not native_window.tray.isVisible()


def test_theme_styles_and_history_remain_safe(native_window):
    dialog = window_module.SettingsDialog(native_window.settings, signed_in=False, parent=native_window)
    assert not dialog.history.isChecked()
    assert not dialog.history.isEnabled()
    dialog.theme.setCurrentIndex(dialog.theme.findData("light"))
    dialog.accept_settings()
    assert dialog.value.theme == "light"
    assert dialog.value.save_history is False
    assert "#F7F7FA" in stylesheet("light")
    assert "#0F0F15" in stylesheet("dark")


def test_detection_settings_require_explicit_opt_in(native_window):
    dialog = window_module.SettingsDialog(native_window.settings, signed_in=False, parent=native_window)
    assert not dialog.detection_enabled.isChecked()
    dialog.detection_enabled.setChecked(True)
    dialog.detection_apps["vlc"].setChecked(False)
    dialog.detection_cooldown.setValue(120)
    dialog.default_source.setCurrentIndex(dialog.default_source.findData("system"))
    dialog.default_target.setCurrentIndex(dialog.default_target.findData("mr"))
    dialog.accept_settings()
    assert dialog.value.detection_enabled
    assert "vlc" not in dialog.value.detection_apps
    assert dialog.value.detection_cooldown_seconds == 120
    assert dialog.value.audio_source == "system" and dialog.value.target == "mr"


def test_microphone_start_stop_and_logout_cleanup(native_window, monkeypatch):
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window._threads and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    class Connection:
        target = "hi"
        def __enter__(self):
            return self
        def close(self):
            pass
    class Source:
        kind = "microphone"
        def __init__(self, device):
            self.device = device
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            while not stop_event.wait(0.01):
                pass
    native_window.auth = Auth()
    native_window.backend.translation = lambda *_args, **_kwargs: Connection()
    monkeypatch.setattr(window_module, "MicrophoneSource", Source)
    mic = AudioDevice(4, "Physical microphone", 1, 0, 48000)
    native_window.devices = DeviceSnapshot((mic,), (), 4, None)
    native_window.microphone.addItem("Physical microphone", 4)
    native_window.microphone.setCurrentIndex(native_window.microphone.findData(4))
    native_window._update_auth_display()
    assert native_window.start_button.isEnabled()
    native_window.start_session()
    assert native_window.live_worker is not None
    assert not native_window.start_button.isEnabled()
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window.session.state is not SessionState.LISTENING and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    assert native_window.session.state is SessionState.LISTENING
    assert native_window.floating.status.text() == "Listening"
    assert native_window.floating.indicator.toolTip() == "Recording"
    assert native_window._shortcut_start_armed
    native_window._caption_received("नमस्कार", "Hello", "mr", "en")
    assert "नमस्कार" in native_window.floating.original.toPlainText()
    native_window.hide()
    assert native_window.floating.isVisible()
    assert native_window.live_worker is not None and native_window.live_worker.isRunning()
    native_window.pause_session()
    assert native_window.session.state is SessionState.PAUSED
    assert native_window.floating.activity.value() == 0
    native_window.resume_session()
    assert native_window.session.state is SessionState.LISTENING
    native_window.sign_out()
    deadline = time.monotonic() + 3
    while (native_window.live_worker or native_window._threads) and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    app.processEvents()
    assert native_window.live_worker is None
    assert native_window.session.state is SessionState.IDLE
    assert not native_window.auth.signed_in
    assert not native_window._shortcut_start_armed
    assert not native_window.floating.original.toPlainText()


@pytest.mark.parametrize("action", ["logout", "quit"])
def test_window_cancels_socket_startup_before_capture(native_window, monkeypatch, action):
    from threading import Event

    entered, release = Event(), Event()
    opened = []
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    class Connection:
        def __enter__(self):
            entered.set()
            assert release.wait(2)
            return self
        def close(self):
            release.set()
    class Source:
        kind = "microphone"
        def __init__(self, device):
            pass
        def run(self, *_args, **_kwargs):
            opened.append(True)
    native_window.auth = Auth()
    native_window.backend.translation = lambda *_args, **_kwargs: Connection()
    monkeypatch.setattr(window_module, "MicrophoneSource", Source)
    mic = AudioDevice(4, "Physical microphone", 1, 0, 48000)
    native_window.devices = DeviceSnapshot((mic,), (), 4, None)
    native_window.microphone.addItem("Physical microphone", 4)
    native_window.microphone.setCurrentIndex(native_window.microphone.findData(4))
    native_window._update_auth_display()
    native_window.start_session()
    worker = native_window.live_worker
    assert worker is not None and entered.wait(2)
    loop = QEventLoop()
    finished = []
    worker.finished.connect(lambda: finished.append(True))
    worker.finished.connect(loop.quit)
    if action == "logout":
        native_window.sign_out()
    else:
        native_window.request_quit()
    if worker.isRunning():
        QTimer.singleShot(3000, loop.quit)
        loop.exec()
    native_window.application.processEvents()
    assert finished
    assert native_window.live_worker is None
    assert not opened
    assert not native_window.floating.isVisible()


def test_global_start_requires_prior_explicit_start(native_window):
    native_window._shortcut_toggle_session()
    assert native_window.live_worker is None
    assert "press Start once" in native_window.message.text()


def test_system_capture_requires_confirmation_and_tray_stop(native_window, monkeypatch):
    class Auth:
        signed_in = True
        def sign_out(self):
            self.signed_in = False
    class Connection:
        target = "hi"
        synthesize_speech = False
        def __enter__(self):
            return self
        def close(self):
            pass
    class Source:
        kind = "system"
        def __init__(self, endpoint):
            self.endpoint = endpoint
        def run(self, on_phrase, *, stop_event, pause_event, on_ready, on_level):
            on_ready()
            while not stop_event.wait(0.01):
                pass
    native_window.auth = Auth()
    native_window.backend.translation = lambda *_args, **_kwargs: Connection()
    monkeypatch.setattr(window_module, "LoopbackSource", Source)
    endpoint = LoopbackEndpoint(7, "Speakers", 48000, 2, True)
    native_window._loopbacks_loaded((endpoint,))
    native_window.audio_source.setCurrentIndex(native_window.audio_source.findData("system"))
    native_window._update_auth_display()
    assert native_window.start_button.isEnabled()
    monkeypatch.setattr(window_module.QMessageBox, "question", lambda *_args: window_module.QMessageBox.StandardButton.No)
    native_window.start_session()
    assert native_window.live_worker is None
    monkeypatch.setattr(window_module.QMessageBox, "question", lambda *_args: window_module.QMessageBox.StandardButton.Yes)
    native_window.start_session()
    app = native_window.application
    deadline = time.monotonic() + 2
    while native_window.session.state is not SessionState.LISTENING and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    assert native_window.session.state is SessionState.LISTENING
    assert native_window.tray.stop_action.isEnabled()
    native_window.hide()
    assert native_window.live_worker is not None and native_window.live_worker.isRunning()
    native_window.tray.stop_action.trigger()
    deadline = time.monotonic() + 2
    while native_window.live_worker and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.005)
    assert native_window.live_worker is None and native_window.session.state is SessionState.IDLE
