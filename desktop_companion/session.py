"""Explicit, thread-safe interpretation lifecycle state for future capture workers."""

from enum import Enum
from threading import RLock


class SessionState(str, Enum):
    IDLE = "idle"
    CONNECTING = "connecting"
    LISTENING = "listening"
    PROCESSING = "processing"
    PAUSED = "paused"
    STOPPING = "stopping"
    DISCONNECTED = "disconnected"
    ERROR = "error"


class SessionTransitionError(RuntimeError):
    pass


class SessionController:
    def __init__(self) -> None:
        self._lock = RLock()
        self._state = SessionState.IDLE
        self._capture_active = False

    @property
    def state(self) -> SessionState:
        with self._lock:
            return self._state

    @property
    def capture_active(self) -> bool:
        with self._lock:
            return self._capture_active

    def start(self, *, authenticated: bool, microphone_selected: bool) -> None:
        with self._lock:
            if self._state not in {SessionState.IDLE, SessionState.DISCONNECTED, SessionState.ERROR}:
                raise SessionTransitionError("An interpretation session is already active.")
            if not authenticated:
                raise SessionTransitionError("Sign in before starting interpretation.")
            if not microphone_selected:
                raise SessionTransitionError("Select an available physical microphone.")
            self._capture_active = False
            self._state = SessionState.CONNECTING

    def capture_started(self) -> None:
        with self._lock:
            if self._state != SessionState.CONNECTING:
                raise SessionTransitionError("Capture cannot start in this session state.")
            self._capture_active = True
            self._state = SessionState.LISTENING

    def processing_started(self) -> None:
        with self._lock:
            if self._state != SessionState.LISTENING:
                raise SessionTransitionError("Processing requires active capture.")
            self._state = SessionState.PROCESSING

    def processing_finished(self) -> None:
        with self._lock:
            if self._state == SessionState.PROCESSING:
                self._state = SessionState.LISTENING if self._capture_active else SessionState.DISCONNECTED

    def pause(self) -> None:
        with self._lock:
            if self._state not in {SessionState.LISTENING, SessionState.PROCESSING}:
                raise SessionTransitionError("Only a listening session can be paused.")
            self._state = SessionState.PAUSED

    def resume(self) -> None:
        with self._lock:
            if self._state != SessionState.PAUSED:
                raise SessionTransitionError("Only a paused session can be resumed.")
            self._state = SessionState.LISTENING if self._capture_active else SessionState.CONNECTING

    def stop(self) -> None:
        with self._lock:
            if self._state == SessionState.IDLE:
                return
            self._state = SessionState.STOPPING
            self._capture_active = False

    def stopped(self) -> None:
        with self._lock:
            self._capture_active = False
            self._state = SessionState.IDLE

    def disconnected(self) -> None:
        with self._lock:
            self._capture_active = False
            self._state = SessionState.DISCONNECTED

    def failed(self) -> None:
        with self._lock:
            self._capture_active = False
            self._state = SessionState.ERROR

