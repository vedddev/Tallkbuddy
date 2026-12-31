"""How much of the shared Groq key each person has used today (UTC)."""

from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import case, or_
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import session as database
from app.db.models import FreeUse


def today() -> date:
    return datetime.now(UTC).date()


async def take_free_request(user_id: UUID, limit: int) -> bool:
    """Count one Groq request, or return False when the day's requests are used up.

    One statement checks and counts, so parallel requests cannot pass the limit.
    It has its own session because live captions run beside the socket's session.
    """

    day = today()
    async with database.get_sessionmaker()() as db:
        insert = sqlite.insert if db.get_bind().dialect.name == "sqlite" else postgresql.insert
        counted = await db.scalar(
            insert(FreeUse).values(user_id=user_id, day=day, requests=1).on_conflict_do_update(
                index_elements=[FreeUse.user_id],
                set_={"day": day, "requests": case((FreeUse.day == day, FreeUse.requests + 1), else_=1)},
                where=or_(FreeUse.day != day, FreeUse.requests < limit),
            ).returning(FreeUse.requests)
        )
        await db.commit()
    return counted is not None


async def free_use_percent(db: AsyncSession, user_id: UUID, limit: int) -> int:
    row = await db.get(FreeUse, user_id)
    return min(100, row.requests * 100 // limit) if row and row.day == today() else 0
