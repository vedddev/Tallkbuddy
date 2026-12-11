"""Compact desktop colors; no dependency on frontend styles."""

from PySide6.QtGui import QColor, QPainter
from PySide6.QtWidgets import QCheckBox
from PySide6.QtCore import Qt

from desktop_companion.palette import palette_for_theme


def stylesheet(theme: str) -> str:
    palette = palette_for_theme(theme)
    bg, surface, raised, border = palette.background, palette.card, palette.secondary, palette.border
    text, muted, accent = palette.body, palette.muted, palette.primary
    return f"""
    QWidget {{ background: {bg}; color: {text}; font-family: 'Geist', 'Noto Sans Devanagari', 'Noto Sans JP', 'Segoe UI', sans-serif; font-size: 10pt; }}
    QMainWindow, QDialog {{ background: {bg}; }}
    QLabel#muted {{ color: {muted}; }}
    QLabel#heading {{ color: {palette.heading}; font-size: 19pt; font-weight: 700; }}
    QFrame#card {{ background: {surface}; border: 1px solid {border}; border-radius: 12px; }}
    QWidget#field {{ background: transparent; }}
    QFrame#card QLabel, QFrame#card QCheckBox, QFrame#card QComboBox, QFrame#card QLineEdit {{ background-color: transparent; }}
    QPushButton {{ background: {raised}; border: 1px solid {border}; border-radius: 9px; min-height: 36px; padding: 4px 13px; font-weight: 600; }}
    QPushButton:hover {{ border-color: {accent}; }}
    QPushButton:pressed {{ background: {palette.sidebar}; }}
    QPushButton:focus, QComboBox:focus, QLineEdit:focus {{ border: 2px solid {accent}; }}
    QPushButton:disabled {{ color: {muted}; }}
    QPushButton#primary {{ background: {accent}; color: {palette.primary_foreground}; border-color: {accent}; }}
    QPushButton#primary:hover {{ background: {palette.primary_hover}; }}
    QPushButton#destructive {{ background: {palette.error}; color: {palette.primary_foreground}; border-color: {palette.error}; }}
    QComboBox, QLineEdit {{ background: {raised}; border: 1px solid {border}; border-radius: 9px; min-height: 36px; padding: 3px 9px; }}
    QComboBox QAbstractItemView {{ background: {surface}; color: {text}; border: 1px solid {border}; selection-background-color: {accent}; selection-color: {palette.primary_foreground}; }}
    QToolTip {{ background: {surface}; color: {text}; border: 1px solid {border}; padding: 5px; }}
    QScrollArea {{ border: 0; background: {bg}; }}
    QScrollBar:vertical {{ background: {bg}; width: 8px; margin: 0; }}
    QScrollBar::handle:vertical {{ background: {border}; border-radius: 4px; min-height: 24px; }}
    QScrollBar::handle:vertical:hover {{ background: {muted}; }}
    QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{ height: 0; }}
    QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{ background: transparent; }}
    """


class ToggleSwitch(QCheckBox):
    """Native checkbox semantics with a compact switch appearance."""

    def __init__(self, label: str) -> None:
        super().__init__(label)
        self.setMinimumHeight(30)

    def paintEvent(self, event) -> None:  # type: ignore[override]
        from PySide6.QtWidgets import QStyleOptionButton, QStyle

        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        palette = palette_for_theme("dark" if self.palette().color(self.backgroundRole()).lightness() < 128 else "light")
        track = QColor(palette.primary if self.isChecked() else palette.muted)
        if not self.isEnabled():
            track.setAlpha(90)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(track)
        painter.drawRoundedRect(0, 5, 38, 20, 10, 10)
        painter.setBrush(QColor(palette.primary_foreground if self.isChecked() else palette.card))
        painter.drawEllipse(21 if self.isChecked() else 3, 7, 16, 16)
        option = QStyleOptionButton()
        self.initStyleOption(option)
        option.rect.setLeft(47)
        self.style().drawControl(QStyle.ControlElement.CE_CheckBoxLabel, option, painter, self)
        if self.hasFocus():
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.setPen(QColor(palette.primary))
            painter.drawRoundedRect(self.rect().adjusted(0, 1, -1, -2), 6, 6)
        painter.end()
