"""Bounded owned glossary storage and Unicode-aware matching."""

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import GlossaryEntry, User
from app.glossary.schemas import GlossaryCreate, GlossaryPage, GlossaryResponse, GlossaryUpdate


MAX_ENTRIES = 500
MAX_PROMPT_ENTRIES = 20
MAX_PROMPT_CHARS = 3000
MAX_MATCHES_PER_ENTRY = 4


@dataclass(frozen=True)
class GlossaryTerm:
    id: UUID
    source_term: str
    preferred_translation: str
    source_language: str
    target_language: str
    case_sensitive: bool


class GlossaryError(Exception):
    status_code = 409
    public_detail = "Glossary operation failed"


class GlossaryNotFound(GlossaryError):
    status_code = 404
    public_detail = "Glossary entry not found"


class GlossaryDuplicate(GlossaryError):
    public_detail = "Glossary term already exists for these languages"


class GlossaryLimit(GlossaryError):
    public_detail = "Glossary entry limit reached"


def _term_key(term: str, case_sensitive: bool) -> str:
    return term if case_sensitive else term.casefold()


async def list_entries(db: AsyncSession, user_id: UUID, offset: int = 0, limit: int = 50) -> GlossaryPage:
    total = await db.scalar(select(func.count()).select_from(GlossaryEntry).where(GlossaryEntry.user_id == user_id)) or 0
    entries = (await db.scalars(
        select(GlossaryEntry).where(GlossaryEntry.user_id == user_id)
        .order_by(GlossaryEntry.created_at.desc(), GlossaryEntry.id.desc()).offset(offset).limit(limit)
    )).all()
    return GlossaryPage(total=total, offset=offset, limit=limit, items=[GlossaryResponse.model_validate(item) for item in entries])


async def load_entries(db: AsyncSession, user_id: UUID) -> list[GlossaryTerm]:
    """Return a bounded snapshot. WebSocket sessions keep this until reconnect."""
    records = (await db.scalars(
        select(GlossaryEntry).where(GlossaryEntry.user_id == user_id)
        .order_by(GlossaryEntry.created_at, GlossaryEntry.id).limit(MAX_ENTRIES)
    )).all()
    return [GlossaryTerm(
        id=item.id, source_term=item.source_term, preferred_translation=item.preferred_translation,
        source_language=item.source_language, target_language=item.target_language,
        case_sensitive=item.case_sensitive,
    ) for item in records]


async def create_entry(db: AsyncSession, user_id: UUID, payload: GlossaryCreate) -> GlossaryResponse:
    # Serialize this user's creates so concurrent requests cannot exceed the cap.
    await db.scalar(select(User.id).where(User.id == user_id).with_for_update())
    total = await db.scalar(select(func.count()).select_from(GlossaryEntry).where(GlossaryEntry.user_id == user_id)) or 0
    if total >= MAX_ENTRIES:
        raise GlossaryLimit
    entry = GlossaryEntry(
        user_id=user_id, source_term=payload.source_term,
        source_term_key=_term_key(payload.source_term, payload.case_sensitive),
        preferred_translation=payload.preferred_translation,
        source_language=payload.source_language or "", target_language=payload.target_language or "",
        case_sensitive=payload.case_sensitive,
    )
    db.add(entry)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise GlossaryDuplicate from None
    await db.refresh(entry)
    return GlossaryResponse.model_validate(entry)


async def update_entry(db: AsyncSession, user_id: UUID, entry_id: UUID, payload: GlossaryUpdate) -> GlossaryResponse:
    entry = await db.scalar(select(GlossaryEntry).where(GlossaryEntry.id == entry_id, GlossaryEntry.user_id == user_id))
    if entry is None:
        raise GlossaryNotFound
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(entry, key, value or "" if key in {"source_language", "target_language"} else value)
    entry.source_term_key = _term_key(entry.source_term, entry.case_sensitive)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise GlossaryDuplicate from None
    await db.refresh(entry)
    return GlossaryResponse.model_validate(entry)


async def delete_entry(db: AsyncSession, user_id: UUID, entry_id: UUID) -> None:
    entry = await db.scalar(select(GlossaryEntry).where(GlossaryEntry.id == entry_id, GlossaryEntry.user_id == user_id))
    if entry is None:
        raise GlossaryNotFound
    await db.delete(entry)
    await db.commit()


def _word_character(char: str) -> bool:
    return bool(char) and (unicodedata.category(char)[0] in {"L", "M", "N"} or char == "_")


def matched_guidance(
    entries: Sequence[GlossaryTerm], text: str, target_language: str, source_language: str | None,
) -> list[dict[str, str]]:
    """Longest-first non-overlapping terms, bounded for the provider prompt."""
    candidates: list[tuple[int, int, GlossaryTerm]] = []
    for entry in entries[:MAX_ENTRIES]:
        if entry.target_language and entry.target_language != target_language:
            continue
        if entry.source_language and entry.source_language != source_language:
            continue
        flags = 0 if entry.case_sensitive else re.IGNORECASE | re.UNICODE
        matches_for_entry = 0
        for match in re.finditer(re.escape(entry.source_term), text, flags):
            start, end = match.span()
            if start > 0 and _word_character(text[start - 1]) and _word_character(text[start]):
                continue
            if end < len(text) and _word_character(text[end - 1]) and _word_character(text[end]):
                continue
            candidates.append((start, end, entry))
            matches_for_entry += 1
            if matches_for_entry >= MAX_MATCHES_PER_ENTRY:
                break
    candidates.sort(key=lambda item: (
        -(item[1] - item[0]),
        -(bool(item[2].target_language) + bool(item[2].source_language)),
        -int(item[2].case_sensitive), item[0], str(item[2].id),
    ))
    accepted: list[tuple[int, int]] = []
    selected: list[dict[str, str]] = []
    selected_ids: set[UUID] = set()
    size = 0
    for start, end, entry in candidates:
        if entry.id in selected_ids:
            continue
        if any(start < other_end and end > other_start for other_start, other_end in accepted):
            continue
        guidance = {"source_term": entry.source_term, "preferred_translation": entry.preferred_translation}
        addition = len(entry.source_term) + len(entry.preferred_translation)
        if size + addition > MAX_PROMPT_CHARS:
            continue
        selected.append(guidance)
        selected_ids.add(entry.id)
        accepted.append((start, end))
        size += addition
        if len(selected) >= MAX_PROMPT_ENTRIES:
            break
    return selected
