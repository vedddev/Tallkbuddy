"""Testable tray action policy; the GUI never advertises unsupported live capture."""

from dataclasses import dataclass

from desktop_companion.session import SessionState


@dataclass(frozen=True)
class TrayActions:
    open_window: bool = True
    settings: bool = True
    quit: bool = True
    start: bool = False
    stop: bool = False
    pause: bool = False
    resume: bool = False


def tray_actions(state: SessionState, *, live_supported: bool = False) -> TrayActions:
    active = state in {SessionState.CONNECTING, SessionState.LISTENING, SessionState.PROCESSING, SessionState.PAUSED, SessionState.STOPPING}
    return TrayActions(
        start=live_supported and state in {SessionState.IDLE, SessionState.DISCONNECTED, SessionState.ERROR},
        stop=live_supported and active,
        pause=live_supported and state in {SessionState.LISTENING, SessionState.PROCESSING},
        resume=live_supported and state == SessionState.PAUSED,
    )

