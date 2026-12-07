"""Short-lived, single-use browser-to-desktop authorization handoffs."""

from dataclasses import dataclass
from secrets import token_urlsafe
from threading import Lock
from time import monotonic

from app.auth.security import hash_session_token


CODE_TTL_SECONDS = 60
MAX_PENDING_CODES = 1000


@dataclass(frozen=True)
class PendingCode:
    user_id: str
    browser_session_id: str
    expires_at: float


class DesktopAuthorizationCodes:
    def __init__(self) -> None:
        self._lock = Lock()
        self._pending: dict[str, PendingCode] = {}

    def issue(self, user_id: str, browser_session_id: str) -> str:
        with self._lock:
            now = monotonic()
            self._pending = {key: item for key, item in self._pending.items() if item.expires_at > now}
            # A browser session may have only one outstanding launch request.
            self._pending = {key: item for key, item in self._pending.items()
                             if item.browser_session_id != browser_session_id}
            if len(self._pending) >= MAX_PENDING_CODES:
                raise ValueError("Desktop authorization is temporarily unavailable")
            code = token_urlsafe(32)
            self._pending[hash_session_token(code)] = PendingCode(
                user_id, browser_session_id, now + CODE_TTL_SECONDS)
            return code

    def consume(self, code: str) -> PendingCode | None:
        if not 32 <= len(code) <= 128:
            return None
        with self._lock:
            item = self._pending.pop(hash_session_token(code), None)
            return item if item and item.expires_at > monotonic() else None
