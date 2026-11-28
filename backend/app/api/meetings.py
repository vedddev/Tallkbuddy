"""Explicit, authenticated meeting summary and transcript Q&A endpoints."""

import hashlib
import asyncio
from time import perf_counter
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
        request.app.state.metrics.increment("provider_rate_limited")
        raise HTTPException(status_code=429, detail="Meeting intelligence rate limit reached", headers={"Retry-After": str(retry_after)})
    key = (user_id, operation, fingerprint)
    async with request.app.state.meeting_lock:
        if key in request.app.state.meeting_active:
            raise HTTPException(status_code=409, detail="This meeting request is already running")
        request.app.state.meeting_active.add(key)
    acquired = False
    try:
        try:
            await asyncio.wait_for(request.app.state.meeting_slots.acquire(), timeout=0.5)
            acquired = True
        except TimeoutError:
            request.app.state.metrics.increment("queue_overflows")
            raise HTTPException(status_code=503, detail="Meeting intelligence is busy") from None
        yield
    finally:
        if acquired:
            request.app.state.meeting_slots.release()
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
        metrics = request.app.state.metrics
        metrics.increment("meeting_summary_requests")
        began = perf_counter()
        try:
            glossary = await load_entries(db, authenticated.user.id)
            await db.rollback()
            report = await asyncio.wait_for(MeetingIntelligenceService(ai, request.app.state.settings).summarize(payload, glossary),
                                            timeout=request.app.state.settings.meeting_request_timeout_seconds)
            metrics.increment("meeting_summary_successes")
            return report
        except ValueError as exc:
            metrics.increment("meeting_validation_failures")
            metrics.increment("meeting_summary_failures")
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except TimeoutError:
            metrics.increment("meeting_summary_failures")
            raise AIProviderTimeout from None
        except asyncio.CancelledError:
            metrics.increment("meeting_cancellations")
            raise
        except Exception:
            metrics.increment("meeting_summary_failures")
            raise
        finally:
            metrics.observe("meeting_summary", (perf_counter() - began) * 1000)


@router.post("/ask", response_model=MeetingAnswer)
async def ask_meeting(
    request: Request, payload: AskRequest,
    authenticated: AuthenticatedSession = Depends(require_csrf),
    ai: AIService = Depends(get_ai_service),
) -> MeetingAnswer:
    await _body_limit(request)
    async with _admit(request, str(authenticated.user.id), "ask", _fingerprint(payload)):
        metrics = request.app.state.metrics
        metrics.increment("meeting_ask_requests")
        began = perf_counter()
        try:
            answer = await asyncio.wait_for(MeetingIntelligenceService(ai, request.app.state.settings).ask(payload),
                                            timeout=request.app.state.settings.meeting_request_timeout_seconds)
            metrics.increment("meeting_ask_successes")
            return answer
        except ValueError as exc:
            metrics.increment("meeting_validation_failures")
            metrics.increment("meeting_ask_failures")
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except TimeoutError:
            metrics.increment("meeting_ask_failures")
            raise AIProviderTimeout from None
        except asyncio.CancelledError:
            metrics.increment("meeting_cancellations")
            raise
        except Exception:
            metrics.increment("meeting_ask_failures")
            raise
        finally:
            metrics.observe("meeting_ask", (perf_counter() - began) * 1000)
