"""Explicit, authenticated meeting summary and transcript Q&A endpoints."""

import hashlib
import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.service import AIProviderTimeout, AIService, get_ai_service
from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_csrf
from app.meetings.schemas import AskRequest, MeetingAnswer, MeetingReport, SummarizeRequest
from app.meetings.service import MeetingIntelligenceService
from app.db.session import get_db_session
from app.glossary.service import load_entries


router = APIRouter(prefix="/meetings", tags=["meetings"], dependencies=[Depends(require_trusted_origin)])


@asynccontextmanager
async def _admit(request: Request, user_id: str, operation: str, fingerprint: str) -> AsyncIterator[None]:
    limiter = request.app.state.meeting_limiter
    retry_after = limiter.retry_after(user_id)
    if retry_after is not None:
        raise HTTPException(status_code=429, detail="Meeting intelligence rate limit reached", headers={"Retry-After": str(retry_after)})
    key = (user_id, operation, fingerprint)
    async with request.app.state.meeting_lock:
        if key in request.app.state.meeting_active:
            raise HTTPException(status_code=409, detail="This meeting request is already running")
        request.app.state.meeting_active.add(key)
    try:
        yield
    finally:
        async with request.app.state.meeting_lock:
            request.app.state.meeting_active.discard(key)


def _fingerprint(payload: SummarizeRequest | AskRequest) -> str:
    return hashlib.sha256(payload.model_dump_json().encode("utf-8")).hexdigest()


async def _body_limit(request: Request) -> None:
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > 1_000_000:
        raise HTTPException(status_code=413, detail="Meeting transcript request is too large")
    if len(await request.body()) > 1_000_000:
        raise HTTPException(status_code=413, detail="Meeting transcript request is too large")


@router.post("/summarize", response_model=MeetingReport)
async def summarize_meeting(
    request: Request, payload: SummarizeRequest,
    authenticated: AuthenticatedSession = Depends(require_csrf),
    ai: AIService = Depends(get_ai_service),
    db: AsyncSession = Depends(get_db_session),
) -> MeetingReport:
    await _body_limit(request)
    async with _admit(request, str(authenticated.user.id), "summary", _fingerprint(payload)):
        try:
            glossary = await load_entries(db, authenticated.user.id)
            await db.rollback()
            return await asyncio.wait_for(MeetingIntelligenceService(ai, request.app.state.settings).summarize(payload, glossary),
                                          timeout=request.app.state.settings.meeting_request_timeout_seconds)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except TimeoutError:
            raise AIProviderTimeout from None


@router.post("/ask", response_model=MeetingAnswer)
async def ask_meeting(
    request: Request, payload: AskRequest,
    authenticated: AuthenticatedSession = Depends(require_csrf),
    ai: AIService = Depends(get_ai_service),
) -> MeetingAnswer:
    await _body_limit(request)
    async with _admit(request, str(authenticated.user.id), "ask", _fingerprint(payload)):
        try:
            return await asyncio.wait_for(MeetingIntelligenceService(ai, request.app.state.settings).ask(payload),
                                          timeout=request.app.state.settings.meeting_request_timeout_seconds)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except TimeoutError:
            raise AIProviderTimeout from None
