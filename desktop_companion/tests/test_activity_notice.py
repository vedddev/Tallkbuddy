"""Offscreen notification checks. No OS, microphone, or provider access."""

import os

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QApplication

from desktop_companion.activity_detection import Activity, ActivityKind
from desktop_companion.activity_notice import ActivityNotice


def test_notice_is_focus_preserving_and_requires_click():
    app = QApplication.instance() or QApplication([])
    calls = []
    notice = ActivityNotice(start=lambda: calls.append("start"), stop=lambda: calls.append("stop"),
                            dismiss=lambda: calls.append("dismiss"), settings=lambda: calls.append("settings"))
    notice.show_activity(Activity("meet", ActivityKind.POSSIBLE_MEETING), source="Auto", target="Hindi",
                         audio_source="System audio", can_start=True)
    app.processEvents()
    assert notice.windowFlags() & Qt.WindowType.WindowDoesNotAcceptFocus
    assert notice.isVisible()
    assert calls == []
    assert "System audio" in notice.languages.text()
    assert "consent" in notice.start_button.toolTip()
    notice.not_now_button.click()
    assert calls == ["dismiss"] and not notice.isVisible()
    notice.apply_theme("light")
    assert "#FFFFFF" in notice.styleSheet()
    notice.show_activity(Activity("youtube", ActivityKind.POSSIBLE_MEDIA), source="English", target="Marathi",
                         audio_source="Microphone", can_start=True)
    notice.start_button.click()
    assert calls[-1] == "start" and not notice.isVisible()
    notice.show_stop_reminder()
    notice.start_button.click()
    assert calls[-1] == "stop" and not notice.isVisible()
    notice.close()
