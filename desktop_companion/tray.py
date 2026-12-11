"""Windows tray actions; unsupported live controls remain disabled."""

from PySide6.QtGui import QAction, QIcon, QPainter, QPixmap, QColor
from PySide6.QtCore import Qt
from PySide6.QtWidgets import QMenu, QSystemTrayIcon

from desktop_companion.session import SessionState
from desktop_companion.tray_model import tray_actions
from desktop_companion.palette import SKY_PRIMARY, DARK


def app_icon(color: str = SKY_PRIMARY) -> QIcon:
    image = QPixmap(32, 32)
    image.fill(QColor(0, 0, 0, 0))
    painter = QPainter(image)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
    painter.setBrush(QColor(color))
    painter.setPen(QColor(color))
    painter.drawEllipse(2, 2, 28, 28)
    painter.setPen(QColor(DARK.primary_foreground))
    painter.drawText(image.rect(), Qt.AlignmentFlag.AlignCenter, "T")
    painter.end()
    return QIcon(image)


class CompanionTray(QSystemTrayIcon):
    def __init__(self, *, open_window, open_settings, start_session,
                 pause_session, resume_session, stop_session, quit_app) -> None:
        super().__init__(app_icon())
        self.setToolTip("TalkBuddy · Not recording")
        menu = QMenu()
        self.open_action = QAction("Open TalkBuddy", menu)
        self.start_action = QAction("Start interpretation", menu)
        self.stop_action = QAction("Stop interpretation", menu)
        self.pause_action = QAction("Pause interpretation", menu)
        self.resume_action = QAction("Resume interpretation", menu)
        self.settings_action = QAction("Settings", menu)
        self.quit_action = QAction("Quit", menu)
        policy = tray_actions(SessionState.IDLE)
        self.start_action.setEnabled(policy.start)
        self.start_action.setToolTip("Start the configured source after signing in.")
        self.stop_action.setEnabled(policy.stop)
        self.pause_action.setEnabled(False)
        self.resume_action.setEnabled(False)
        self.open_action.triggered.connect(open_window)
        self.start_action.triggered.connect(start_session)
        self.pause_action.triggered.connect(pause_session)
        self.resume_action.triggered.connect(resume_session)
        self.settings_action.triggered.connect(open_settings)
        self.stop_action.triggered.connect(stop_session)
        self.quit_action.triggered.connect(quit_app)
        menu.addAction(self.open_action)
        menu.addAction(self.start_action)
        menu.addAction(self.pause_action)
        menu.addAction(self.resume_action)
        menu.addAction(self.stop_action)
        menu.addSeparator()
        menu.addAction(self.settings_action)
        menu.addAction(self.quit_action)
        self.setContextMenu(menu)
        self.activated.connect(lambda reason: open_window() if reason == QSystemTrayIcon.ActivationReason.DoubleClick else None)

    def update_state(self, state: SessionState, *, live_supported: bool = False) -> None:
        policy = tray_actions(state, live_supported=live_supported)
        self.start_action.setEnabled(policy.start)
        self.stop_action.setEnabled(policy.stop)
        self.pause_action.setEnabled(policy.pause)
        self.resume_action.setEnabled(policy.resume)
        color = (DARK.error if state in {SessionState.LISTENING, SessionState.PROCESSING}
                 else DARK.warning if state in {SessionState.CONNECTING, SessionState.PAUSED, SessionState.STOPPING}
                 else SKY_PRIMARY)
        self.setIcon(app_icon(color))
