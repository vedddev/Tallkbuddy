"""Offscreen checks for the optional Qt shell; no devices or backend are used."""

import os
import time

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")

from PySide6.QtCore import QSettings
from PySide6.QtWidgets import QApplication, QScrollArea

import desktop_companion.window as window_module
from desktop_companion.devices import DeviceSnapshot
from desktop_companion.loopback_capture import LoopbackEndpoint
from desktop_bridge.audio_devices import AudioDevice
from desktop_companion.session import SessionState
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
