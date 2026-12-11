"""One lightweight, non-activating view over the companion's existing session."""

from __future__ import annotations

from collections.abc import Callable
import ctypes
import sys

from PySide6.QtCore import QPoint, QPropertyAnimation, QRect, QSize, Qt, QTimer
from PySide6.QtGui import QColor, QCursor, QGuiApplication, QMouseEvent, QPainter, QTextCursor
from PySide6.QtWidgets import (
    QComboBox, QFrame, QGraphicsDropShadowEffect, QHBoxLayout, QLabel, QPlainTextEdit, QProgressBar, QPushButton,
    QVBoxLayout, QWidget,
)

from desktop_companion.session import SessionState
from desktop_companion.settings import CompanionSettings
from desktop_companion.palette import SKY_PRIMARY, accent_for_theme, palette_for_theme


ACTIVE_STATES = {SessionState.CONNECTING, SessionState.LISTENING, SessionState.PROCESSING,
                 SessionState.PAUSED, SessionState.STOPPING}


def animations_enabled() -> bool:
    """Honor the Windows client-area animation accessibility preference."""
    if sys.platform != "win32":
        return False
    enabled = ctypes.c_int()
    try:
        return bool(ctypes.windll.user32.SystemParametersInfoW(0x1042, 0, ctypes.byref(enabled), 0) and enabled.value)
    except (AttributeError, OSError):
        return False


def clamp_position(position: QPoint, size: QSize, bounds: QRect) -> QPoint:
    return QPoint(
        max(bounds.left(), min(position.x(), bounds.right() - size.width() + 1)),
        max(bounds.top(), min(position.y(), bounds.bottom() - size.height() + 1)),
    )


def nearest_bounds(center: QPoint, bounds: list[QRect]) -> QRect:
    """Choose the closest available screen in Qt's DPI-aware logical coordinates."""
    return min(bounds, key=lambda rect:
        (center.x() - max(rect.left(), min(center.x(), rect.right()))) ** 2
        + (center.y() - max(rect.top(), min(center.y(), rect.bottom()))) ** 2)


class DragSurface(QFrame):
    def __init__(self, moved: Callable[[QPoint], None], parent: QWidget) -> None:
        super().__init__(parent)
        self._moved = moved
        self._offset: QPoint | None = None
        self.setObjectName("floatSurface")

    def mousePressEvent(self, event: QMouseEvent) -> None:  # type: ignore[override]
        if event.button() == Qt.MouseButton.LeftButton:
            self._offset = event.globalPosition().toPoint() - self.window().pos()
            event.accept()
            return
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event: QMouseEvent) -> None:  # type: ignore[override]
        if self._offset is not None and event.buttons() & Qt.MouseButton.LeftButton:
            self.window().move(event.globalPosition().toPoint() - self._offset)
            event.accept()
            return
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event: QMouseEvent) -> None:  # type: ignore[override]
        if self._offset is not None:
            self._offset = None
            self._moved(self.window().pos())
        super().mouseReleaseEvent(event)


class AudioWaveform(QWidget):
    """Small meter driven solely by the capture worker's measured input level."""

    def __init__(self, parent: QWidget) -> None:
        super().__init__(parent)
        self.level = 0.0
        self._accent = SKY_PRIMARY
        self.setFixedSize(30, 24)
        self.setAccessibleName("Measured audio activity")
        self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)

    def set_level(self, level: float) -> None:
        self.level = max(0.0, min(1.0, level))
        self.update()

    def set_theme(self, theme: str) -> None:
        self._accent = accent_for_theme(theme)
        self.update()

    def paintEvent(self, event) -> None:  # type: ignore[override]
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor(self._accent))
        heights = (0.45, 0.75, 1.0, 0.65, 0.9)
        for index, factor in enumerate(heights):
            height = 3 + round(self.level * factor * 18)
            painter.drawRoundedRect(1 + index * 6, (24 - height) / 2, 3, height, 1.5, 1.5)


class FloatingCaptions(QWidget):
    def __init__(self, settings: CompanionSettings, *, start: Callable[[], None],
                 pause_resume: Callable[[], None], stop: Callable[[], None],
                 open_main: Callable[[], None], copy: Callable[[], None],
                 clear: Callable[[], None], moved: Callable[[int, int], None],
                 open_settings: Callable[[], None] | None = None,
                 source_changed: Callable[[str], None] | None = None,
                 target_changed: Callable[[str], None] | None = None) -> None:
        flags = Qt.WindowType.Tool | Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowDoesNotAcceptFocus
        if settings.always_on_top:
            flags |= Qt.WindowType.WindowStaysOnTopHint
        super().__init__(None, flags)
        self.setObjectName("floatingWindow")
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
        self.setWindowTitle("TalkBuddy captions")
        self._settings = settings
        self._moved = moved
        self._mode = "idle"
        self._state = SessionState.IDLE
        self._capture_active = False
        self._status_detail = ""
        self._source_kind = "microphone"
        self._fade: QPropertyAnimation | None = None
        self._working_timer = QTimer(self)
        self._working_timer.setInterval(450)
        self._working_timer.timeout.connect(self._advance_working)
        self._working_frame = 0
        self._build(start, pause_resume, stop, open_main, copy, clear,
                    open_settings or open_main, source_changed, target_changed)
        self.apply_settings(settings)
        self.set_session(SessionState.IDLE, capture_active=False, can_start=False)
        self._place_initial()
        application = QGuiApplication.instance()
        if application is not None:
            application.screenRemoved.connect(self._screen_removed)

    @property
    def mode(self) -> str:
        return self._mode

    def _build(self, start, pause_resume, stop, open_main, copy, clear,
               open_settings, source_changed, target_changed) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(7, 7, 7, 7)
        surface = DragSurface(self._drag_finished, self)
        shadow = QGraphicsDropShadowEffect(surface)
        shadow.setBlurRadius(12)
        shadow.setOffset(0, 2)
        shadow.setColor(QColor(0, 0, 0, 72))
        surface.setGraphicsEffect(shadow)
        outer.addWidget(surface)
        layout = QVBoxLayout(surface)
        layout.setContentsMargins(10, 5, 10, 5)
        layout.setSpacing(6)
        row = QHBoxLayout()
        row.setSpacing(4)
        self.indicator = QLabel("●")
        self.indicator.setAccessibleName("Recording status")
        self.status = QLabel("Idle")
        self.status.setFixedWidth(55)
        self.duration = QLabel("00:00")
        for label in (self.indicator, self.status, self.duration):
            label.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        row.addWidget(self.indicator)
        row.addWidget(self.status)
        self.waveform = AudioWaveform(surface)
        row.addWidget(self.waveform)
        row.addStretch(1)
        row.addWidget(self.duration)
        self.start_button = self._button("▶", start, "Start configured interpretation")
        self.pause_button = self._button("Ⅱ", pause_resume, "Pause or resume interpretation")
        self.stop_button = self._button("■", stop, "Stop interpretation immediately")
        self.expand_button = self._button("⌃", self.toggle_captions, "Expand or collapse captions")
        for button in (self.start_button, self.pause_button, self.stop_button, self.expand_button):
            button.setFixedSize(26, 29)
            row.addWidget(button)
        layout.addLayout(row)
        self.activity = QProgressBar()
        self.activity.setRange(0, 100)
        self.activity.setValue(0)
        self.activity.setTextVisible(False)
        self.activity.setFixedHeight(3)
        self.activity.setAccessibleName("Measured audio activity")
        self.activity.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        self.activity.hide()  # Retained for accessibility and existing level consumers.
        self.advanced = QWidget()
        controls = QHBoxLayout(self.advanced)
        controls.setContentsMargins(0, 0, 0, 0)
        controls.setSpacing(6)
        self.source_select = QComboBox()
        self.source_select.setAccessibleName("Audio source")
        self.source_select.addItem("Microphone", "microphone")
        self.source_select.addItem("System audio", "system")
        self.target_select = QComboBox()
        self.target_select.setAccessibleName("Target language")
        if source_changed is not None:
            self.source_select.currentIndexChanged.connect(
                lambda _index: source_changed(str(self.source_select.currentData())))
        if target_changed is not None:
            self.target_select.currentIndexChanged.connect(
                lambda _index: target_changed(str(self.target_select.currentData())))
        self.settings_button = self._button("Settings", open_settings, "Open TalkBuddy settings")
        self.open_button = self._button("Open", open_main, "Open TalkBuddy main window")
        controls.addWidget(self.source_select, 1)
        controls.addWidget(self.target_select, 1)
        controls.addWidget(self.settings_button)
        controls.addWidget(self.open_button)
        layout.addWidget(self.advanced)
        self.caption_area = QWidget()
        caption_layout = QVBoxLayout(self.caption_area)
        caption_layout.setContentsMargins(0, 3, 0, 0)
        caption_layout.setSpacing(5)
        self.original_label = QLabel("Original")
        self.original = QPlainTextEdit()
        self.original.setReadOnly(True)
        self.original.setMaximumBlockCount(60)
        self.original.setPlaceholderText("Finalized original captions appear here.")
        self.translated_label = QLabel("Translated")
        self.translated = QPlainTextEdit()
        self.translated.setReadOnly(True)
        self.translated.setMaximumBlockCount(60)
        self.translated.setPlaceholderText("Finalized translated captions appear here.")
        caption_layout.addWidget(self.original_label)
        caption_layout.addWidget(self.original)
        caption_layout.addWidget(self.translated_label)
        caption_layout.addWidget(self.translated)
        footer = QHBoxLayout()
        footer.addWidget(self._button("Copy", copy, "Copy current captions"))
        footer.addWidget(self._button("Clear", clear, "Clear current captions"))
        footer.addStretch(1)
        caption_layout.addLayout(footer)
        layout.addWidget(self.caption_area)
        self.caption_area.hide()
        self._resize_for_mode()

    @staticmethod
    def _button(label: str, callback: Callable[[], None], accessible: str) -> QPushButton:
        button = QPushButton(label)
        button.setAccessibleName(accessible)
        button.clicked.connect(callback)
        button.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        return button

    def apply_settings(self, settings: CompanionSettings) -> None:
        self._settings = settings
        self.waveform.set_theme(settings.theme)
        self.setWindowOpacity(settings.caption_opacity)
        self.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, settings.always_on_top)
        self.original.setStyleSheet(f"font-size: {settings.caption_font_size}pt;")
        self.translated.setStyleSheet(f"font-size: {settings.caption_font_size}pt;")
        bilingual = settings.caption_mode == "bilingual"
        self.original_label.setVisible(bilingual and self._mode == "expanded")
        self.original.setVisible(bilingual and self._mode == "expanded")
        self.setStyleSheet(self._style(settings.theme))
        self._resize_for_mode()
        self.ensure_visible()

    @staticmethod
    def _style(theme: str) -> str:
        palette = palette_for_theme(theme)
        surface, text, muted, border = palette.card, palette.body, palette.muted, palette.border
        raised, accent = palette.secondary, palette.primary
        return f"""
        QWidget#floatingWindow {{ background: transparent; color: {text}; font-family: 'Geist', 'Noto Sans Devanagari', 'Noto Sans JP', 'Segoe UI', sans-serif; }}
        QFrame#floatSurface {{ background: {surface}; border: 1px solid {border}; border-radius: 24px; }}
        QLabel {{ background: transparent; color: {text}; }}
        QPlainTextEdit {{ background: {raised}; color: {text}; border: 1px solid {border}; border-radius: 9px; padding: 6px; }}
        QPushButton {{ background: {raised}; color: {text}; border: 1px solid {border}; border-radius: 10px; min-height: 24px; padding: 2px 7px; }}
        QPushButton:hover {{ border-color: {accent}; background: {palette.sidebar}; }}
        QPushButton:focus, QComboBox:focus {{ border: 2px solid {accent}; }}
        QPushButton:disabled {{ color: {muted}; }}
        QComboBox {{ background: {raised}; color: {text}; border: 1px solid {border}; border-radius: 8px; padding: 4px; min-height: 24px; }}
        QComboBox::drop-down {{ border: 0; width: 18px; }}
        QProgressBar {{ background: {border}; border: 0; border-radius: 2px; }}
        QProgressBar::chunk {{ background: {accent}; border-radius: 2px; }}
        """

    def set_session(self, state: SessionState, *, capture_active: bool, can_start: bool) -> None:
        self._state = state
        self._capture_active = capture_active
        if state != SessionState.PROCESSING:
            self._status_detail = ""
        working = state == SessionState.PROCESSING and not self._status_detail and animations_enabled()
        if working and not self._working_timer.isActive():
            self._working_frame = 0
            self._working_timer.start()
        elif not working:
            self._working_timer.stop()
        if self._mode != "expanded":
            self._mode = "active" if state in ACTIVE_STATES else "idle"
        labels = {SessionState.CONNECTING: "Connect", SessionState.LISTENING: "Listening",
                  SessionState.PROCESSING: "Working", SessionState.PAUSED: "Paused",
                  SessionState.STOPPING: "Stopping", SessionState.DISCONNECTED: "Offline"}
        self.status.setText(self._status_detail or labels.get(state, state.value.capitalize()))
        self.status.setToolTip(self._status_detail or state.value.capitalize())
        self.indicator.setText("●" if capture_active else "◉" if self._source_kind == "microphone" else "▣")
        palette = palette_for_theme(self._settings.theme)
        color = palette.error if capture_active and state != SessionState.PAUSED else (
            palette.warning if state in {SessionState.PAUSED, SessionState.CONNECTING, SessionState.STOPPING} else palette.primary)
        self.indicator.setStyleSheet(f"color: {color}; font-size: 14pt;")
        self.indicator.setToolTip("Recording" if capture_active and state != SessionState.PAUSED else state.value.capitalize())
        self.start_button.setEnabled(can_start and state not in ACTIVE_STATES)
        self.stop_button.setEnabled(state in ACTIVE_STATES)
        self.pause_button.setEnabled(state in {SessionState.LISTENING, SessionState.PROCESSING, SessionState.PAUSED})
        self.start_button.setVisible(state not in ACTIVE_STATES)
        self.stop_button.setVisible(state in ACTIVE_STATES)
        self.pause_button.setVisible(state in {SessionState.LISTENING, SessionState.PROCESSING, SessionState.PAUSED})
        self.pause_button.setText("▶" if state == SessionState.PAUSED else "Ⅱ")
        self.pause_button.setToolTip("Resume" if state == SessionState.PAUSED else "Pause")
        self.source_select.setEnabled(state not in ACTIVE_STATES)
        self.target_select.setEnabled(state not in ACTIVE_STATES)
        if not capture_active or state in {SessionState.PAUSED, SessionState.STOPPING}:
            self.set_level(0)
        self._resize_for_mode()

    def set_level(self, value: float) -> None:
        measured = max(0.0, min(1.0, value)) if self._capture_active and self._state != SessionState.PAUSED else 0.0
        self.activity.setValue(round(measured * 100))
        self.waveform.set_level(measured)

    def set_stage(self, stage: str) -> None:
        """Only show stages emitted by the live worker, never inferred from elapsed time."""
        self._status_detail = {"playing": "Speaking", "translating": "Translating"}.get(stage, "")
        self.status.setText(self._status_detail or self._state.value.capitalize())
        if stage == "playing":
            self.set_level(0)  # Input is suppressed; no output-level measurement exists.
        if self._status_detail:
            self._working_timer.stop()

    def _advance_working(self) -> None:
        self._working_frame = (self._working_frame + 1) % 3
        self.status.setText("Working" + "." * self._working_frame)

    def set_languages(self, targets: list[tuple[str, str]], source: str, target: str) -> None:
        self._source_kind = source
        if not self._capture_active:
            self.indicator.setText("◉" if source == "microphone" else "▣")
        self.target_select.blockSignals(True)
        self.target_select.clear()
        for label, code in targets:
            self.target_select.addItem(label, code)
        self.target_select.setCurrentIndex(self.target_select.findData(target))
        self.target_select.blockSignals(False)
        self.source_select.blockSignals(True)
        self.source_select.setCurrentIndex(self.source_select.findData(source))
        self.source_select.blockSignals(False)

    def set_duration(self, value: str) -> None:
        self.duration.setText(value)

    def add_caption(self, original: str, translated: str, detected: str, target: str) -> None:
        self.original.appendPlainText(f"[{detected}] {original}")
        self.translated.appendPlainText(f"[{target}] {translated}")
        self.original.moveCursor(QTextCursor.MoveOperation.End)
        self.translated.moveCursor(QTextCursor.MoveOperation.End)

    def clear_captions(self) -> None:
        self.original.clear()
        self.translated.clear()

    def toggle_captions(self) -> None:
        if self._mode == "expanded":
            self._mode = "active" if self._state in ACTIVE_STATES else "idle"
        else:
            self._mode = "expanded"
        self.expand_button.setText("⌄" if self._mode == "expanded" else "⌃")
        self._resize_for_mode()
        if self.isVisible() and animations_enabled():
            if self._fade is not None:
                self._fade.stop()
            self._fade = QPropertyAnimation(self, b"windowOpacity", self)
            self._fade.setDuration(160)
            self._fade.setStartValue(self._settings.caption_opacity * 0.8)
            self._fade.setEndValue(self._settings.caption_opacity)
            self._fade.start()

    def _resize_for_mode(self) -> None:
        expanded = self._mode == "expanded"
        self.advanced.setVisible(expanded)
        self.caption_area.setVisible(expanded)
        bilingual = self._settings.caption_mode == "bilingual"
        self.original_label.setVisible(expanded and bilingual)
        self.original.setVisible(expanded and bilingual)
        self.translated_label.setVisible(expanded)
        self.translated.setVisible(expanded)
        width = self._settings.caption_width if expanded else 280
        height = 360 if expanded and bilingual else 250 if expanded else 56
        self.setFixedSize(width, height)
        self.ensure_visible()

    def _place_initial(self) -> None:
        if self._settings.widget_x is not None:
            self.move(self._settings.widget_x, self._settings.widget_y)
            self.ensure_visible()
            return
        self._place_default()

    def _place_default(self) -> None:
        # First use follows the monitor under the pointer. Explicitly dragged
        # coordinates remain authoritative on later shows.
        screen = QGuiApplication.screenAt(QCursor.pos()) or QGuiApplication.primaryScreen()
        if screen is None:
            return
        bounds = screen.availableGeometry()
        x = bounds.left() + (bounds.width() - self.width()) // 2
        y = bounds.top() + 24 if self._settings.caption_position == "top" else bounds.bottom() - self.height() - 24
        self.move(clamp_position(QPoint(x, y), self.size(), bounds))

    def place_on_active_monitor(self) -> None:
        """Position a never-dragged widget when it is first shown."""
        self._place_default()

    def ensure_visible(self) -> None:
        screens = QGuiApplication.screens()
        if not screens:
            return
        center = self.geometry().center()
        screen = QGuiApplication.screenAt(center)
        bounds = screen.availableGeometry() if screen else nearest_bounds(
            center, [item.availableGeometry() for item in screens])
        self.move(clamp_position(self.pos(), self.size(), bounds))

    def _screen_removed(self, _screen) -> None:
        QTimer.singleShot(0, self.ensure_visible)

    def reset_position(self) -> None:
        self._place_default()
        self._moved(self.pos().x(), self.pos().y())

    def _drag_finished(self, position: QPoint) -> None:
        self.ensure_visible()
        self._moved(self.pos().x(), self.pos().y())

    def closeEvent(self, event) -> None:  # type: ignore[override]
        self._working_timer.stop()
        if self._fade is not None:
            self._fade.stop()
        super().closeEvent(event)
