"""The daily limit on the shared Groq key."""

import asyncio
from datetime import date
from uuid import uuid4

import pytest

from app.ai import free_use
from app.core.config import Settings
from app.db import session as database_session
from tests.test_auth import AuthHarness, VALID_USER, auth_harness  # noqa: F401 - isolated database fixture
from tests.test_groq_key import FakeGroq, KEY, URL, groq, headers, logged_in, save, translate  # noqa: F401 - fixtures
from tests.test_websocket import ORIGIN, START, wav_chunk


@pytest.fixture
def limited(logged_in: AuthHarness, monkeypatch: pytest.MonkeyPatch) -> AuthHarness:  # noqa: F811
    monkeypatch.setattr(logged_in.client.app.state.settings, "free_daily_requests", 2)
    monkeypatch.setattr(database_session, "get_sessionmaker", lambda: logged_in.sessionmaker)
    return logged_in


def percent(harness: AuthHarness) -> int | None:
    return harness.client.get(URL).json()["free_use_percent"]


def test_limit_stops_requests_before_groq_and_resets_the_next_day(
    limited: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch,  # noqa: F811
) -> None:
    monkeypatch.setattr(free_use, "today", lambda: date(2027, 1, 1))
    assert percent(limited) == 0
    assert translate(limited).status_code == 200
    assert percent(limited) == 50
    assert translate(limited).status_code == 200
    refused = translate(limited)
    assert refused.status_code == 429 and "own Groq key in Settings" in refused.json()["detail"]
    assert percent(limited) == 100 and len(groq.used) == 2
    monkeypatch.setattr(free_use, "today", lambda: date(2027, 1, 2))
    assert percent(limited) == 0
    assert translate(limited).status_code == 200
    assert percent(limited) == 50


def test_own_key_is_never_limited(limited: AuthHarness, groq: type[FakeGroq]) -> None:  # noqa: F811
    for _ in range(3):
        translate(limited)
    save(limited)
    assert percent(limited) is None
    assert [translate(limited).status_code for _ in range(3)] == [200] * 3
    assert groq.used == ["shared-key"] * 2 + [KEY] * 3


def test_each_account_has_its_own_limit(limited: AuthHarness) -> None:
    for _ in range(3):
        translate(limited)
    other = {**VALID_USER, "email": "someone-else@example.com"}
    limited.client.post("/api/auth/register", json=other)
    limited.client.post("/api/auth/login", json={"email": other["email"], "password": other["password"]})
    assert percent(limited) == 0
    assert translate(limited).status_code == 200


def test_live_session_explains_the_limit_and_closes(limited: AuthHarness, groq: type[FakeGroq]) -> None:  # noqa: F811
    translate(limited)
    with limited.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json(START)
        assert socket.receive_json()["type"] == "ready"
        socket.send_bytes(wav_chunk())
        while (message := socket.receive_json())["type"] == "processing":
            pass
        # Transcription used the last request, so the words are kept and the translation is refused.
        assert (message["code"], message["recoverable"], message["original"]) == ("daily_limit", False, "Hello")
        assert socket.receive()["type"] == "websocket.close"
    assert len(groq.used) == 1


def test_no_limit_unless_configured(logged_in: AuthHarness, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    def unused() -> None:
        raise AssertionError("the free_use table must not be needed")

    monkeypatch.setattr(database_session, "get_sessionmaker", unused)
    assert percent(logged_in) is None
    assert translate(logged_in).status_code == 200
    assert Settings(_env_file=None, free_daily_requests="").free_daily_requests is None


def test_parallel_requests_cannot_pass_the_limit_on_postgres() -> None:
    """The check and the count must stay one statement; PostgreSQL then locks the row."""

    from sqlalchemy.dialects import postgresql

    statements: list[str] = []

    class Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args: object) -> None:
            return None

        def get_bind(self):
            return type("Bind", (), {"dialect": postgresql.dialect()})

        async def scalar(self, statement):
            statements.append(str(statement.compile(dialect=postgresql.dialect())))

        async def commit(self) -> None:
            return None

    original = database_session.get_sessionmaker
    database_session.get_sessionmaker = lambda: Session
    try:
        assert asyncio.run(free_use.take_free_request(uuid4(), 5)) is False
    finally:
        database_session.get_sessionmaker = original
    assert len(statements) == 1
    assert "ON CONFLICT (user_id) DO UPDATE" in statements[0] and "WHERE free_use.day !=" in statements[0]
