"""Bounded, single-use WebSocket handoff for a separate browser and API origin."""

from dataclasses import dataclass
from secrets import token_urlsafe
from threading import Lock
from time import monotonic

from app.auth.security import hash_session_token


TICKET_TTL_SECONDS = 30
MAX_PENDING_TICKETS = 256


@dataclass(frozen=True)
class PendingTicket:
    user_id: str
    session_token: str
    session_hash: str
    expires_at: float


class WebSocketTickets:
    def __init__(self) -> None:
        self._lock = Lock()
        self._pending: dict[str, PendingTicket] = {}

    def issue(self, session_token: str, user_id: str) -> str:
        with self._lock:
            now = monotonic()
            session_hash = hash_session_token(session_token)
            self._pending = {key: item for key, item in self._pending.items()
                             if item.expires_at > now and item.session_hash != session_hash}
            if len(self._pending) >= MAX_PENDING_TICKETS:
                raise ValueError("WebSocket authorization is temporarily unavailable")
            ticket = token_urlsafe(32)
            self._pending[hash_session_token(ticket)] = PendingTicket(user_id, session_token, session_hash, now + TICKET_TTL_SECONDS)
            return ticket

    def consume(self, ticket: str) -> PendingTicket | None:
        if not isinstance(ticket, str) or not 32 <= len(ticket) <= 128:
            return None
        with self._lock:
            item = self._pending.pop(hash_session_token(ticket), None)
            return item if item and item.expires_at > monotonic() else None
