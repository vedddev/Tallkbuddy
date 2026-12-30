"""Async SQLAlchemy engine and request-scoped sessions."""

from collections.abc import AsyncIterator
from functools import lru_cache
import logging
import ssl
from typing import Any, Callable

from sqlalchemy import event
from sqlalchemy.engine import ExceptionContext, make_url
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings


logger = logging.getLogger(__name__)


class DatabaseConfigurationError(RuntimeError):
    """Database URL is missing or incompatible with the async driver."""


class DatabaseUnavailableError(SQLAlchemyError):
    """The database could not be reached or did not answer in time."""


def _connect(dialect: Any, _record: Any, cargs: Any, cparams: Any) -> Any:
    """Open a driver connection, reporting network failures as database errors.

    SQLAlchemy translates PostgreSQL errors but lets the driver's raw
    TimeoutError and OSError through, which callers would treat as a bug (500).
    """
    try:
        return dialect.connect(*cargs, **cparams)
    except (TimeoutError, OSError) as exc:
        logger.warning("Database connection failed (%s)", type(exc).__name__)
        raise DatabaseUnavailableError("Database connection failed") from exc


def _ping_or_reconnect(ping: Callable[[Any], bool]) -> Callable[[Any], bool]:
    """Let the pool replace a connection whose pre-ping gets no network answer.

    Without this the raw driver error escapes the pool and fails the request.
    """

    def checked_ping(connection: Any) -> bool:
        try:
            return ping(connection)
        except (TimeoutError, OSError) as exc:
            logger.warning("Pooled database connection lost (%s)", type(exc).__name__)
            return False

    return checked_ping


def _translate_statement_error(context: ExceptionContext) -> SQLAlchemyError | None:
    """Apply the same translation to statements that time out or lose the network."""

    if isinstance(context.original_exception, (TimeoutError, OSError)):
        return DatabaseUnavailableError("Database statement failed")
    return None


def database_connection_options(url: str, tls_required: bool) -> tuple[object, dict]:
    """Translate a Neon-style sslmode URL into verified asyncpg TLS settings."""
    try:
        parsed = make_url(url)
    except (ArgumentError, ValueError):
        raise DatabaseConfigurationError("DATABASE_URL is invalid") from None
    if parsed.drivername != "postgresql+asyncpg":
        raise DatabaseConfigurationError("DATABASE_URL must use the postgresql+asyncpg driver")
    if "channel_binding" in parsed.query:
        raise DatabaseConfigurationError("asyncpg does not support channel_binding in DATABASE_URL")
    sslmode = parsed.query.get("sslmode")
    if sslmode and sslmode not in {"require", "verify-ca", "verify-full"}:
        raise DatabaseConfigurationError("DATABASE_URL has an unsupported sslmode")
    parsed = parsed.difference_update_query(["sslmode"])
    options = {"ssl": ssl.create_default_context()} if tls_required or sslmode else {}
    return parsed, options


@lru_cache
def get_engine() -> AsyncEngine:
    """Create the connection pool without opening a connection."""

    settings = get_settings()
    url = settings.database_url
    if not url:
        raise DatabaseConfigurationError("DATABASE_URL must use the postgresql+asyncpg driver")
    parsed_url, tls_options = database_connection_options(url, settings.database_tls_required)
    engine = create_async_engine(
        parsed_url,
        pool_pre_ping=True,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
        pool_timeout=settings.database_pool_timeout_seconds,
        connect_args={
            "timeout": settings.database_connect_timeout_seconds,
            "command_timeout": settings.database_command_timeout_seconds,
            **tls_options,
        },
    )
    event.listen(engine.sync_engine, "do_connect", _connect)
    event.listen(engine.sync_engine, "handle_error", _translate_statement_error)
    dialect = engine.sync_engine.dialect
    dialect.do_ping = _ping_or_reconnect(dialect.do_ping)
    return engine


@lru_cache
def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    """Provide sessions that never expire ORM objects after commit."""

    return async_sessionmaker(get_engine(), expire_on_commit=False)


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """Yield a session, rolling back on request failure and closing on exit."""

    async with get_sessionmaker()() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
