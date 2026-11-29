"""Authenticated glossary CRUD API."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_csrf, require_current_user
from app.db.models import User
from app.db.session import get_db_session
from app.glossary.schemas import GlossaryCreate, GlossaryPage, GlossaryResponse, GlossaryUpdate
from app.glossary.service import create_entry, delete_entry, list_entries, update_entry


router = APIRouter(prefix="/glossary", tags=["glossary"])


@router.get("", response_model=GlossaryPage)
async def get_glossary(
    offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100),
    user: User = Depends(require_current_user), db: AsyncSession = Depends(get_db_session),
) -> GlossaryPage:
    return await list_entries(db, user.id, offset, limit)


@router.post("", response_model=GlossaryResponse, status_code=201, dependencies=[Depends(require_trusted_origin)])
async def post_glossary(
    payload: GlossaryCreate, authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> GlossaryResponse:
    return await create_entry(db, authenticated.user.id, payload)


@router.patch("/{entry_id}", response_model=GlossaryResponse, dependencies=[Depends(require_trusted_origin)])
async def patch_glossary(
    entry_id: UUID, payload: GlossaryUpdate,
    authenticated: AuthenticatedSession = Depends(require_csrf), db: AsyncSession = Depends(get_db_session),
) -> GlossaryResponse:
    return await update_entry(db, authenticated.user.id, entry_id, payload)


@router.delete("/{entry_id}", status_code=204, dependencies=[Depends(require_trusted_origin)])
async def remove_glossary(
    entry_id: UUID, authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    await delete_entry(db, authenticated.user.id, entry_id)
    return Response(status_code=204)
