"""Async SQLAlchemy engine and request-scoped sessions."""

from collections.abc import AsyncIterator
from functools import lru_cache
import ssl

from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings


class DatabaseConfigurationError(RuntimeError):
    """Database URL is missing or incompatible with the async driver."""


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
    return create_async_engine(
        parsed_url,
        pool_pre_ping=True,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
        pool_timeout=settings.database_pool_timeout_seconds,
        connect_args={"command_timeout": settings.database_command_timeout_seconds, **tls_options},
    )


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
