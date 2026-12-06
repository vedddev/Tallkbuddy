"""Offscreen widget and mocked RegisterHotKey checks; never capture audio."""

import ctypes
from ctypes import wintypes
import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")

from PySide6.QtCore import QEvent, QPoint, QPointF, QRect, QSettings, QSize, Qt
from PySide6.QtGui import QMouseEvent
from PySide6.QtWidgets import QApplication, QWidget

from desktop_companion.floating import FloatingCaptions, clamp_position, nearest_bounds
from desktop_companion.hotkeys import FIRST_ID, WM_HOTKEY, HotkeyManager
from desktop_companion.session import SessionState
from desktop_companion.settings import CompanionSettings
from desktop_companion.shortcut_config import DEFAULT_SHORTCUTS, HotkeyError, parse_shortcut, validate_shortcuts


@pytest.fixture
def app():
    return QApplication.instance() or QApplication([])


@pytest.fixture
def widget(app):
    calls = []
    floating = FloatingCaptions(
        CompanionSettings(), start=lambda: calls.append("start"),
        pause_resume=lambda: calls.append("pause"), stop=lambda: calls.append("stop"),
        open_main=lambda: calls.append("open"), copy=lambda: calls.append("copy"),
        clear=lambda: calls.append("clear"), moved=lambda x, y: calls.append((x, y)),
    )
    floating.show()
    app.processEvents()
    yield floating, calls
    floating.close()


def test_shortcuts_validate_and_reject_conflicts():
    specs = validate_shortcuts(DEFAULT_SHORTCUTS)
    assert specs[0].virtual_key == 0x20
    assert parse_shortcut("control+alt+7").label == "Ctrl+Alt+7"
    with pytest.raises(HotkeyError, match="same global shortcut"):
        validate_shortcuts((DEFAULT_SHORTCUTS[0],) * len(DEFAULT_SHORTCUTS))
    with pytest.raises(HotkeyError, match="include Ctrl"):
        parse_shortcut("Shift+Space")


class FakeHotkeys:
    def __init__(self, reject=None):
        self.active = {}
        self.reject = reject

    def register(self, identifier, modifiers, virtual_key):
        if (modifiers, virtual_key) == self.reject:
            return False
        self.active[identifier] = (modifiers, virtual_key)
        return True

    def unregister(self, identifier):
        self.active.pop(identifier, None)


def test_registration_dispatch_debounce_and_cleanup(app):
    backend = FakeHotkeys()
    now = [1.0]
    calls = []
    manager = HotkeyManager({"toggle_session": lambda: calls.append("session"),
                             "emergency_stop": lambda: calls.append("emergency")},
                            backend=backend, clock=lambda: now[0])
    manager.apply(True, DEFAULT_SHORTCUTS)
    assert len(backend.active) == len(DEFAULT_SHORTCUTS)
    assert manager.dispatch(FIRST_ID)
    assert manager.dispatch(FIRST_ID)
    assert calls == ["session"]
    now[0] += 0.36
    manager.dispatch(FIRST_ID)
    manager.dispatch(FIRST_ID + 4)
    manager.dispatch(FIRST_ID + 4)
    assert calls == ["session", "session", "emergency", "emergency"]
    assert manager.registered[FIRST_ID + 5] == "toggle_widget"
    assert not manager.dispatch(123)
    manager.unregister_all()
    assert not backend.active


def test_shortcut_conflict_restores_previous_registration(app):
    backend = FakeHotkeys()
    manager = HotkeyManager({}, backend=backend)
    manager.apply(True, DEFAULT_SHORTCUTS)
    previous = backend.active.copy()
    alternative = ("Ctrl+Alt+Space", *DEFAULT_SHORTCUTS[1:])
    spec = parse_shortcut(alternative[0])
    backend.reject = spec.modifiers, spec.virtual_key
    with pytest.raises(HotkeyError, match="another application"):
        manager.apply(True, alternative)
    assert backend.active == previous
    manager.apply(False, DEFAULT_SHORTCUTS)
    assert not backend.active


def test_native_filter_dispatches_only_registered_hotkey_messages(app):
    calls = []
    manager = HotkeyManager({"open_window": lambda: calls.append("open")}, backend=FakeHotkeys())
    manager.apply(True, DEFAULT_SHORTCUTS)
    event = wintypes.MSG()
    event.message = WM_HOTKEY
    event.wParam = FIRST_ID + 3
    assert not manager.nativeEventFilter(b"windows_generic_MSG", ctypes.addressof(event))
    assert manager.nativeEventFilter(b"windows_dispatcher_MSG", ctypes.addressof(event))
    assert calls == ["open"]
    event.message = 0
    assert not manager.nativeEventFilter(b"windows_dispatcher_MSG", ctypes.addressof(event))
    manager.unregister_all()


def test_widget_session_controls_and_recording_indicator(widget):
    floating, calls = widget
    assert floating.mode == "idle"
    assert floating.size() == QSize(280, 56)
    assert not floating.advanced.isVisible()
    assert not floating.start_button.isEnabled()
    floating.set_session(SessionState.IDLE, capture_active=False, can_start=True)
    floating.start_button.click()
    assert calls == ["start"]
    floating.set_session(SessionState.LISTENING, capture_active=True, can_start=True)
    floating.set_level(0.47)
    assert floating.activity.value() == 47
    assert floating.waveform.level == 0.47
    assert floating.indicator.toolTip() == "Recording"
    assert not floating.start_button.isEnabled()
    floating.pause_button.click()
    floating.set_session(SessionState.PAUSED, capture_active=False, can_start=False)
    assert floating.pause_button.toolTip() == "Resume"
    assert floating.activity.value() == 0
    assert floating.waveform.level == 0
    floating.stop_button.click()
    floating.set_session(SessionState.IDLE, capture_active=False, can_start=True)
    assert calls == ["start", "pause", "stop"]
    assert floating.indicator.toolTip() == "Idle"


def test_widget_captions_unicode_bounded_and_modes(widget):
    floating, calls = widget
    floating.toggle_captions()
    assert floating.mode == "expanded"
    assert floating.advanced.isVisible()
    floating.add_caption("नमस्कार 日本語", "नमस्ते मराठी", "mr", "hi")
    assert "日本語" in floating.original.toPlainText()
    assert "मराठी" in floating.translated.toPlainText()
    for number in range(80):
        floating.add_caption(str(number), str(number), "en", "hi")
    assert floating.original.document().blockCount() <= 60
    assert floating.original.toPlainText().splitlines()[0] == "[en] 20"
    floating.apply_settings(CompanionSettings(caption_mode="translated", theme="light"))
    assert not floating.original.isVisible()
    assert floating.translated.isVisible()
    assert "#FFFFFF" in floating.styleSheet()
    floating.clear_captions()
    assert not floating.original.toPlainText() and not floating.translated.toPlainText()
    floating.expand_button.click()
    assert floating.mode == "idle"


def test_widget_source_target_controls_and_stage_use_shared_session(app):
    selected = []
    floating = FloatingCaptions(
        CompanionSettings(), start=lambda: None, pause_resume=lambda: None,
        stop=lambda: None, open_main=lambda: None, copy=lambda: None,
        clear=lambda: None, moved=lambda _x, _y: None,
        source_changed=lambda value: selected.append(("source", value)),
        target_changed=lambda value: selected.append(("target", value)),
    )
    try:
        floating.show()
        floating.set_languages([("Hindi", "hi"), ("Marathi", "mr")], "microphone", "hi")
        assert selected == []  # State synchronization does not change main-window selections.
        floating.toggle_captions()
        floating.source_select.setCurrentIndex(floating.source_select.findData("system"))
        floating.target_select.setCurrentIndex(floating.target_select.findData("mr"))
        assert selected == [("source", "system"), ("target", "mr")]
        floating.set_session(SessionState.LISTENING, capture_active=True, can_start=False)
        assert not floating.source_select.isEnabled() and not floating.target_select.isEnabled()
        floating.set_level(0.6)
        floating.set_stage("playing")
        assert floating.status.text() == "Speaking"
        assert floating.waveform.level == 0
        floating.set_session(SessionState.IDLE, capture_active=False, can_start=True)
        assert floating.status.text() == "Idle"
    finally:
        floating.close()


def test_widget_position_and_non_activating_flags(widget):
    floating, calls = widget
    assert floating.windowFlags() & Qt.WindowType.WindowDoesNotAcceptFocus
    assert floating.windowFlags() & Qt.WindowType.Tool
    assert clamp_position(QPoint(-100, 900), QSize(300, 100), QRect(0, 0, 800, 600)) == QPoint(0, 500)
    screens = [QRect(0, 0, 800, 600), QRect(900, 0, 800, 600)]
    assert nearest_bounds(QPoint(870, 200), screens) == screens[1]
    floating.reset_position()
    assert isinstance(calls[-1], tuple)


def test_widget_drag_reports_clamped_position(widget, app):
    floating, calls = widget
    surface = floating.findChild(QWidget, "floatSurface")
    assert surface is not None
    start = floating.pos()
    local = QPointF(20, 20)
    global_start = QPointF(start.x() + 20, start.y() + 20)
    surface.mousePressEvent(QMouseEvent(QEvent.Type.MouseButtonPress, local, global_start,
                                       Qt.MouseButton.LeftButton, Qt.MouseButton.LeftButton, Qt.KeyboardModifier.NoModifier))
    surface.mouseMoveEvent(QMouseEvent(QEvent.Type.MouseMove, local, global_start + QPointF(45, 20),
                                      Qt.MouseButton.NoButton, Qt.MouseButton.LeftButton, Qt.KeyboardModifier.NoModifier))
    surface.mouseReleaseEvent(QMouseEvent(QEvent.Type.MouseButtonRelease, local, global_start + QPointF(45, 20),
                                         Qt.MouseButton.LeftButton, Qt.MouseButton.NoButton, Qt.KeyboardModifier.NoModifier))
    app.processEvents()
    assert calls[-1] == (floating.pos().x(), floating.pos().y())


def test_settings_persist_only_non_sensitive_widget_preferences(tmp_path):
    store = QSettings(str(tmp_path / "prefs.ini"), QSettings.Format.IniFormat)
    settings = CompanionSettings(caption_mode="translated", caption_font_size=17,
                                 caption_opacity=0.8, caption_width=500, caption_position="top",
                                 widget_x=20, widget_y=30, shortcuts_enabled=False)
    settings.save(store)
    store.sync()
    loaded = CompanionSettings.from_store(store)
    assert loaded.caption_mode == "translated"
    assert loaded.caption_font_size == 17
    assert loaded.caption_opacity == 0.8
    assert loaded.caption_width == 500
    assert (loaded.widget_x, loaded.widget_y) == (20, 30)
    assert not loaded.shortcuts_enabled
    assert all(word not in store.allKeys() for word in ("password", "cookie", "transcript", "audio"))
