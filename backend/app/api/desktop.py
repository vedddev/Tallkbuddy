"""Authenticated website-to-desktop relay; no audio or session tokens in commands."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone
from uuid import UUID

from app.ai.languages import parse_target_language
from app.api.auth import require_trusted_origin
from app.auth.dependencies import AuthenticatedSession, require_authenticated_session, require_csrf
from app.auth.security import csrf_token_for_session
from app.auth.service import create_session
from app.db.models import User, UserSession
from app.db.session import get_db_session
from app.desktop.relay import DesktopRelay, RelayError


router = APIRouter(prefix="/desktop", tags=["desktop"])
WriteAuth = [Depends(require_trusted_origin)]


class LeaseProof(BaseModel):
    lease_id: str = Field(min_length=32, max_length=32)
    lease_secret: str = Field(min_length=32, max_length=128)


class Heartbeat(LeaseProof):
    state: Literal["idle", "connecting", "listening", "processing", "paused", "stopping", "disconnected", "error"]
    source: Literal["microphone", "system"]
    target: str = Field(min_length=2, max_length=16)
    source_language: str = Field(default="auto", min_length=2, max_length=16)
    capture_active: bool


class CommandRequest(BaseModel):
    action: Literal["start", "pause", "resume", "stop", "expand"]
    source: Literal["microphone", "system"] | None = None
    target: str | None = Field(default=None, min_length=2, max_length=16)
    source_language: str | None = Field(default=None, min_length=2, max_length=16)


def checked_source_language(value: str) -> str:
    if value == "auto":
        return value
    try:
        return parse_target_language(value)
    except ValueError as exc:
        raise HTTPException(422, detail="Unsupported source language") from exc


def require_trusted_desktop_origin(request: Request) -> None:
    """Allow the native client's direct backend origin only on relay endpoints."""
    settings = request.app.state.settings
    if (settings.app_env == "production" and settings.backend_origin
            and request.headers.get("origin") == settings.backend_origin):
        return
    require_trusted_origin(request)


class CommandAck(LeaseProof):
    command_id: str = Field(min_length=32, max_length=32)


class ExchangeRequest(BaseModel):
    code: str = Field(min_length=32, max_length=128)


def relay(request: Request) -> DesktopRelay:
    return request.app.state.desktop_relay


def safe_call(callback):
    try:
        return callback()
    except RelayError as exc:
        raise HTTPException(exc.status_code, detail=str(exc)) from exc


@router.post("/authorize", dependencies=WriteAuth)
async def desktop_authorize(request: Request, response: Response,
                            authenticated: AuthenticatedSession = Depends(require_csrf)):
    """Browser issues a single-use code; no session token enters the launch URI."""
    if authenticated.session.parent_session_id is not None:
        raise HTTPException(403, detail="Desktop sessions cannot authorize another desktop session")
    response.headers["Cache-Control"] = "no-store"
    try:
        code = request.app.state.desktop_authorization.issue(
            str(authenticated.user.id), str(authenticated.session.id))
    except ValueError as exc:
        raise HTTPException(503, detail=str(exc)) from exc
    return {"code": code, "expires_in": 60}


@router.post("/exchange")
async def desktop_exchange(payload: ExchangeRequest, request: Request, response: Response,
                           db: AsyncSession = Depends(get_db_session)):
    """Redeem once, only while the initiating browser session remains active."""
    response.headers["Cache-Control"] = "no-store"
    client_ip = request.client.host if request.client else "unknown"
    retry_after = request.app.state.desktop_exchange_limiter.retry_after(client_ip)
    if retry_after is not None:
        request.app.state.metrics.increment("desktop_pairing_failures")
        raise HTTPException(429, detail="Too many desktop authorization attempts",
                            headers={"Retry-After": str(retry_after)})
    pending = request.app.state.desktop_authorization.consume(payload.code)
    if pending is None:
        request.app.state.metrics.increment("desktop_pairing_failures")
        raise HTTPException(401, detail="Desktop authorization expired or already used")
    active = await db.execute(
        select(UserSession, User).join(User, UserSession.user_id == User.id).where(
            UserSession.id == UUID(pending.browser_session_id),
            UserSession.user_id == UUID(pending.user_id),
            UserSession.parent_session_id.is_(None),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > datetime.now(timezone.utc),
            User.is_active.is_(True),
        ).with_for_update(of=UserSession))
    row = active.one_or_none()
    if row is None:
        request.app.state.metrics.increment("desktop_pairing_failures")
        raise HTTPException(401, detail="Browser session is no longer active")
    browser_session, user = row
    token = await create_session(db, user, request.app.state.settings.auth_session_days,
                                 parent_session=browser_session)
    return {"session_token": token, "csrf_token": csrf_token_for_session(token),
            "account_name": user.name}


@router.get("/status")
async def desktop_status(request: Request, response: Response,
                         authenticated: AuthenticatedSession = Depends(require_authenticated_session)):
    response.headers["Cache-Control"] = "no-store"
    return relay(request).status(str(authenticated.user.id))


@router.post("/register", dependencies=[Depends(require_trusted_desktop_origin)])
async def desktop_register(request: Request, response: Response,
                           authenticated: AuthenticatedSession = Depends(require_csrf)):
    response.headers["Cache-Control"] = "no-store"
    return safe_call(lambda: relay(request).register(str(authenticated.user.id)))


@router.post("/heartbeat", dependencies=[Depends(require_trusted_desktop_origin)])
async def desktop_heartbeat(payload: Heartbeat, request: Request,
                            authenticated: AuthenticatedSession = Depends(require_csrf)):
    try:
        target = parse_target_language(payload.target)
    except ValueError as exc:
        raise HTTPException(422, detail="Unsupported target language") from exc
    safe_call(lambda: relay(request).heartbeat(str(authenticated.user.id), payload.lease_id,
                                              payload.lease_secret, payload.state, payload.source,
                                              target, payload.capture_active,
                                              checked_source_language(payload.source_language)))
    return {"ok": True}


@router.post("/request", dependencies=WriteAuth)
async def desktop_request(payload: CommandRequest, request: Request,
                          authenticated: AuthenticatedSession = Depends(require_csrf)):
    retry_after = request.app.state.desktop_command_limiter.retry_after(str(authenticated.user.id))
    if retry_after is not None:
        raise HTTPException(429, detail="Too many desktop commands", headers={"Retry-After": str(retry_after)})
    if payload.action == "start":
        if payload.source is None or payload.target is None:
            raise HTTPException(422, detail="Choose an audio source and target language")
        try:
            target = parse_target_language(payload.target)
        except ValueError as exc:
            raise HTTPException(422, detail="Unsupported target language") from exc
        source_language = checked_source_language(payload.source_language or "auto")
    else:
        if payload.source is not None or payload.target is not None or payload.source_language is not None:
            raise HTTPException(422, detail="Only Start accepts source and target language")
        target = None
        source_language = None
    command_id = safe_call(lambda: relay(request).request(str(authenticated.user.id), payload.action,
                                                          payload.source, target, source_language))
    return {"accepted": True, "command_id": command_id}


@router.post("/next", dependencies=[Depends(require_trusted_desktop_origin)])
async def desktop_next(payload: LeaseProof, request: Request,
                       authenticated: AuthenticatedSession = Depends(require_csrf)):
    return {"command": safe_call(lambda: relay(request).next(str(authenticated.user.id),
                                                               payload.lease_id, payload.lease_secret))}


@router.post("/ack", dependencies=[Depends(require_trusted_desktop_origin)])
async def desktop_ack(payload: CommandAck, request: Request,
                      authenticated: AuthenticatedSession = Depends(require_csrf)):
    safe_call(lambda: relay(request).acknowledge(str(authenticated.user.id), payload.lease_id,
                                                 payload.lease_secret, payload.command_id))
    return {"ok": True}


@router.post("/unregister", dependencies=[Depends(require_trusted_desktop_origin)])
async def desktop_unregister(payload: LeaseProof, request: Request,
                             authenticated: AuthenticatedSession = Depends(require_csrf)):
    safe_call(lambda: relay(request).unregister(str(authenticated.user.id), payload.lease_id,
                                                payload.lease_secret))
    return {"ok": True}
