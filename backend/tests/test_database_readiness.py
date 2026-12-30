"""Readiness behavior during slow connections, outages and recovery.

Loopback sockets stand in for an unreachable database, so the real engine and
driver run without PostgreSQL.
"""

import asyncio
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import httpx
import pytest
from sqlalchemy import create_engine, event, text

from app.core.config import Settings
from app.db import session as database_session
from app.db.readiness import DatabaseNotReady, DatabaseReadiness
from app.main import create_app


# Tests replace get_sessionmaker, so keep the cached originals for cleanup.
CACHED_FACTORIES = (database_session.get_engine, database_session.get_sessionmaker)


class FakeDatabase:
    """Sessions whose connection opens only when ``reachable`` is set."""

    def __init__(self) -> None:
        self.reachable = asyncio.Event()
        self.error: Exception | None = None
        self.opened = 0
        self.closed = 0

    def __call__(self) -> "FakeDatabase":
        return self

    async def __aenter__(self) -> "FakeDatabase":
        self.opened += 1
        return self

    async def __aexit__(self, *_args: object) -> None:
        self.closed += 1

    async def execute(self, _statement: object) -> None:
        await self.reachable.wait()
        if self.error is not None:
            raise self.error


def use_fake(monkeypatch: pytest.MonkeyPatch) -> FakeDatabase:
    fake = FakeDatabase()
    monkeypatch.setattr(database_session, "get_sessionmaker", lambda: fake)
    return fake


@asynccontextmanager
async def api_client(monkeypatch: pytest.MonkeyPatch, port: int = 1, **overrides: object) -> AsyncIterator[httpx.AsyncClient]:
    """An application whose engine points at a loopback port, disposed afterwards."""

    settings = Settings(
        _env_file=None, app_env="test", database_pool_size=1, database_max_overflow=0,
        database_url=f"postgresql+asyncpg://user:private-password@127.0.0.1:{port}/readiness_test",
        **overrides,
    )
    monkeypatch.setattr(database_session, "get_settings", lambda: settings)
    # The application's logging setup would replace pytest's capture handler.
    monkeypatch.setattr("app.main.configure_logging", lambda _level: None)
    for factory in CACHED_FACTORIES:
        factory.cache_clear()
    app = create_app(settings)
    # Unhandled exceptions must appear as the 500 a real client would receive.
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client
    finally:
        await app.state.database_readiness.aclose()
        await database_session.get_engine().dispose()
        for factory in CACHED_FACTORIES:
            factory.cache_clear()


@asynccontextmanager
async def silent_server() -> AsyncIterator[int]:
    """Accept TCP connections but never speak PostgreSQL."""

    async def hold(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            await reader.read()
        except OSError:
            pass
        finally:
            writer.close()

    server = await asyncio.start_server(hold, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        server.close()


async def refused_port() -> int:
    async with silent_server() as port:
        return port


def login(client: httpx.AsyncClient) -> Awaitable[httpx.Response]:
    return client.post("/api/auth/login", json={"email": "user@example.com", "password": "correct-horse-battery"})


def run(test: Callable[[], Awaitable[None]]) -> None:
    asyncio.run(test())


def test_slow_connection_survives_the_deadline_and_serves_the_next_check(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        async with api_client(monkeypatch, health_check_timeout_seconds=0.1) as client:
            for _ in range(2):
                response = await client.get("/api/health/ready")
                assert response.status_code == 503
                assert response.json() == {"detail": "Database unavailable"}
            # Both checks waited on one attempt rather than starting over.
            assert (fake.opened, fake.closed) == (1, 0)

            fake.reachable.set()
            assert (await client.get("/api/health/ready")).status_code == 200
            assert fake.opened == fake.closed

    run(scenario)


def test_default_deadline_covers_a_cold_hosted_connection(monkeypatch: pytest.MonkeyPatch) -> None:
    """The first hosted check after a deploy or idle spell needs 3 seconds or more."""

    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        async with api_client(monkeypatch) as client:
            asyncio.get_running_loop().call_later(3.5, fake.reachable.set)
            assert (await client.get("/api/health/ready")).status_code == 200
        assert (fake.opened, fake.closed) == (1, 1)

    run(scenario)

def test_success_is_never_reused_after_the_database_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        fake.reachable.set()
        async with api_client(monkeypatch) as client:
            statuses = []
            for error in (None, ConnectionResetError("private host"), RuntimeError("private bug"), None):
                fake.error = error
                response = await client.get("/api/health/ready")
                assert "private" not in response.text
                statuses.append(response.status_code)
            assert statuses == [200, 503, 503, 200]
            assert (fake.opened, fake.closed) == (4, 4)

    run(scenario)


def test_concurrent_checks_share_one_connection(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        async with api_client(monkeypatch) as client:
            requests = [asyncio.create_task(client.get("/api/health/ready")) for _ in range(5)]
            await asyncio.sleep(0.05)
            fake.reachable.set()
            assert [response.status_code for response in await asyncio.gather(*requests)] == [200] * 5
        assert (fake.opened, fake.closed) == (1, 1)

    run(scenario)


def test_disconnected_caller_does_not_cancel_the_shared_probe(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        readiness = DatabaseReadiness(probe_limit_seconds=5)
        caller = asyncio.create_task(readiness.check(5))
        await asyncio.sleep(0.02)
        caller.cancel()
        with pytest.raises(asyncio.CancelledError):
            await caller
        fake.reachable.set()
        await readiness.check(5)
        assert (fake.opened, fake.closed) == (1, 1)

    run(scenario)


def test_stuck_probe_is_bounded_and_releases_its_connection(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        readiness = DatabaseReadiness(probe_limit_seconds=0.1)
        with pytest.raises(DatabaseNotReady) as caught:
            await readiness.check(5)
        assert caught.value.category == "TimeoutError"
        assert (fake.opened, fake.closed) == (1, 1)

    run(scenario)


def test_shutdown_cancels_an_unfinished_probe(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        fake = use_fake(monkeypatch)
        readiness = DatabaseReadiness(probe_limit_seconds=30)
        with pytest.raises(DatabaseNotReady) as caught:
            await readiness.check(0.02)
        assert caught.value.category == "deadline_exceeded"
        await readiness.aclose()
        assert (fake.opened, fake.closed) == (1, 1)

    run(scenario)


@pytest.mark.parametrize("outage", ["refused", "silent"])
def test_unreachable_database_returns_503_and_leaks_no_connection(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture, outage: str,
) -> None:
    async def exercise(port: int) -> None:
        async with api_client(
            monkeypatch, port, health_check_timeout_seconds=5, database_connect_timeout_seconds=1,
        ) as client:
            # Login used to answer 500 here, or wait for the driver's 60 s default.
            for response in (await client.get("/api/health/ready"), await login(client)):
                assert response.status_code == 503
                assert response.json() == {"detail": "Database unavailable"}
            assert database_session.get_engine().pool.checkedout() == 0

    async def scenario() -> None:
        if outage == "refused":
            await exercise(await refused_port())
        else:
            async with silent_server() as port:
                await asyncio.wait_for(exercise(port), 15)

    with caplog.at_level(logging.WARNING):
        run(scenario)
    assert "Database health check failed (DatabaseUnavailableError)" in caplog.messages
    assert any(message.startswith("Database connection failed (") for message in caplog.messages)
    assert "private-password" not in caplog.text


@pytest.mark.parametrize(("raised", "expected"), [
    (TimeoutError(), database_session.DatabaseUnavailableError),
    (ConnectionResetError(), database_session.DatabaseUnavailableError),
    (ValueError("application bug"), ValueError),
])
def test_only_network_statement_failures_are_translated(raised: Exception, expected: type[Exception]) -> None:
    """Check the engine hook itself; SQLite supplies a working connection."""

    engine = create_engine("sqlite://")
    event.listen(engine, "handle_error", database_session._translate_statement_error)

    @event.listens_for(engine, "do_execute")
    def fail(*_args: object) -> None:
        raise raised

    with engine.connect() as connection, pytest.raises(expected):
        connection.execute(text("SELECT 1"))
    engine.dispose()


def test_pool_replaces_a_connection_that_stops_answering() -> None:
    engine = create_engine("sqlite://", pool_pre_ping=True)
    opened: list[object] = []
    event.listen(engine, "connect", lambda connection, _record: opened.append(connection))
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))

    def silent(_connection: object) -> bool:
        raise TimeoutError

    engine.dialect.do_ping = database_session._ping_or_reconnect(silent)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT 1")) == 1
    assert len(opened) == 2
    engine.dispose()


def test_application_engine_uses_the_guarded_ping(monkeypatch: pytest.MonkeyPatch) -> None:
    async def scenario() -> None:
        async with api_client(monkeypatch):
            ping = database_session.get_engine().sync_engine.dialect.do_ping
            assert ping.__qualname__.startswith("_ping_or_reconnect")

    run(scenario)
