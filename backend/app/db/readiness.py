"""Database readiness probe that does not abandon a connection still being opened."""

import asyncio
import logging
from time import perf_counter

from sqlalchemy import text

from app.db import session as database


logger = logging.getLogger(__name__)


class DatabaseNotReady(Exception):
    """The database has not answered; ``category`` is safe to log."""

    def __init__(self, category: str) -> None:
        super().__init__(category)
        self.category = category


class DatabaseReadiness:
    """Share one live ``SELECT 1`` between concurrent health checks.

    A caller waits only for its own deadline. The probe itself keeps running
    after that, up to ``probe_limit_seconds``, so a slow first connection reaches
    the pool instead of being discarded and restarted by every health check.
    Finished results are never reused: success always means that the database
    answered while the caller was waiting.
    """

    def __init__(self, probe_limit_seconds: float) -> None:
        self._probe_limit_seconds = probe_limit_seconds
        self._probe: asyncio.Task[None] | None = None

    async def check(self, timeout_seconds: float) -> None:
        """Return when the database answers, otherwise raise ``DatabaseNotReady``."""

        if self._probe is None or self._probe.done():
            self._probe = asyncio.create_task(self._run(timeout_seconds))
            self._probe.add_done_callback(_retrieve_result)
        probe = self._probe
        # Unlike wait_for(), wait() leaves the probe running on timeout or when
        # the HTTP client disconnects.
        done, _ = await asyncio.wait({probe}, timeout=timeout_seconds)
        if not done:
            raise DatabaseNotReady("deadline_exceeded")
        if probe.cancelled():
            raise DatabaseNotReady("cancelled")
        error = probe.exception()
        if error is not None:
            raise DatabaseNotReady(type(error).__name__) from error

    async def aclose(self) -> None:
        """Stop an unfinished probe before the engine is disposed."""

        if self._probe is not None and not self._probe.done():
            self._probe.cancel()
            await asyncio.wait({self._probe})

    async def _run(self, deadline_seconds: float) -> None:
        started = perf_counter()
        async with asyncio.timeout(self._probe_limit_seconds):
            async with database.get_sessionmaker()() as session:
                await session.execute(text("SELECT 1"))
        elapsed = perf_counter() - started
        if elapsed > deadline_seconds:
            logger.info(
                "Database answered after the health check deadline",
                extra={"operation": "database_probe", "duration_ms": int(elapsed * 1000)},
            )


def _retrieve_result(probe: "asyncio.Task[None]") -> None:
    """Log a failure that no caller may be waiting for any more."""

    if not probe.cancelled() and (error := probe.exception()) is not None:
        logger.warning("Database probe failed (%s)", type(error).__name__)
