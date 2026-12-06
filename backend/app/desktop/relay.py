"""Bounded desktop presence and command queues. No audio or credentials are stored."""

from collections import deque
from dataclasses import dataclass, field
from secrets import compare_digest, token_urlsafe
from threading import Lock
from time import monotonic
from uuid import uuid4


LEASE_SECONDS = 15
MAX_COMMANDS = 8
MAX_LEASES = 1000


@dataclass
class Lease:
    lease_id: str
    secret: str
    expires_at: float
    state: str = "idle"
    source: str = "microphone"
    target: str = "hi"
    source_language: str = "auto"
    capture_active: bool = False
    commands: deque[dict] = field(default_factory=lambda: deque(maxlen=MAX_COMMANDS))
    pending: dict | None = None


class RelayError(ValueError):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


class DesktopRelay:
    def __init__(self) -> None:
        self._lock = Lock()
        self._leases: dict[str, Lease] = {}

    def _active(self, user_id: str) -> Lease | None:
        lease = self._leases.get(user_id)
        if lease and lease.expires_at <= monotonic():
            del self._leases[user_id]
            return None
        return lease

    def register(self, user_id: str) -> dict[str, str]:
        with self._lock:
            if self._active(user_id):
                raise RelayError("A desktop connection is already active.", 409)
            if len(self._leases) >= MAX_LEASES:
                for key in tuple(self._leases):
                    self._active(key)
                if len(self._leases) >= MAX_LEASES:
                    raise RelayError("Desktop connection capacity reached.", 503)
            lease = Lease(uuid4().hex, token_urlsafe(32), monotonic() + LEASE_SECONDS)
            self._leases[user_id] = lease
            return {"lease_id": lease.lease_id, "lease_secret": lease.secret}

    def _owned(self, user_id: str, lease_id: str, secret: str) -> Lease:
        lease = self._active(user_id)
        if not lease or not compare_digest(lease.lease_id, lease_id) or not compare_digest(lease.secret, secret):
            raise RelayError("Desktop connection unavailable.", 404)
        return lease

    def heartbeat(self, user_id: str, lease_id: str, secret: str, state: str,
                  source: str, target: str, capture_active: bool,
                  source_language: str = "auto") -> None:
        with self._lock:
            lease = self._owned(user_id, lease_id, secret)
            lease.state, lease.source, lease.target = state, source, target
            lease.source_language = source_language
            lease.capture_active = capture_active
            lease.expires_at = monotonic() + LEASE_SECONDS

    def status(self, user_id: str) -> dict:
        with self._lock:
            lease = self._active(user_id)
            if not lease:
                return {"available": False, "state": "disconnected", "source": None,
                        "target": None, "source_language": None, "capture_active": False}
            return {"available": True, "state": lease.state, "source": lease.source,
                    "target": lease.target, "source_language": lease.source_language,
                    "capture_active": lease.capture_active}

    def request(self, user_id: str, action: str, source: str | None, target: str | None,
                source_language: str | None = None) -> str:
        with self._lock:
            lease = self._active(user_id)
            if not lease:
                raise RelayError("TalkBuddy Desktop is not connected.", 409)
            if action == "start" and (lease.state not in {"idle", "disconnected", "error"}
                                      or lease.pending is not None
                                      or any(item["action"] == "start" for item in lease.commands)):
                raise RelayError("Interpretation is already active or starting.", 409)
            if len(lease.commands) >= MAX_COMMANDS:
                raise RelayError("Desktop command queue is full.", 429)
            command_id = uuid4().hex
            lease.commands.append({"id": command_id, "action": action, "source": source,
                                   "target": target, "source_language": source_language})
            return command_id

    def next(self, user_id: str, lease_id: str, secret: str) -> dict | None:
        with self._lock:
            lease = self._owned(user_id, lease_id, secret)
            lease.expires_at = monotonic() + LEASE_SECONDS
            if lease.pending is not None or not lease.commands:
                return None
            lease.pending = lease.commands.popleft()
            return lease.pending.copy()

    def acknowledge(self, user_id: str, lease_id: str, secret: str, command_id: str) -> None:
        with self._lock:
            lease = self._owned(user_id, lease_id, secret)
            if lease.pending is None or not compare_digest(lease.pending["id"], command_id):
                raise RelayError("Desktop command unavailable.", 404)
            lease.pending = None

    def unregister(self, user_id: str, lease_id: str, secret: str) -> None:
        with self._lock:
            self._owned(user_id, lease_id, secret)
            del self._leases[user_id]
