"""Registration, login, logout, and current-user routes."""

import logging
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import AuthenticatedSession, require_csrf, require_current_user
from app.auth.password_reset import (
    RESET_MINUTES,
    InvalidResetLink,
    create_reset_token,
    find_reset_user,
    reset_password,
)
from app.auth.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegistrationRequest,
    ResetPasswordRequest,
    UserResponse,
)
from app.auth.security import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME, csrf_token_for_session
from app.auth.service import (
    DuplicateEmailError,
    InvalidInvitationError,
    authenticate_user,
    create_session,
    register_user,
    register_invited_user,
    revoke_session,
)
from app.core.config import LOCAL_DEVELOPMENT_ORIGINS, Settings
from app.core.email import send_password_reset
from app.db.models import User
from app.db.session import get_db_session


router = APIRouter(prefix="/auth", tags=["auth"])


def _origin(url: str) -> str:
    parsed = urlsplit(url)
    return f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else ""


def require_trusted_origin(request: Request) -> None:
    """Reject browser writes that originate outside this API's allowed origins."""

    settings: Settings = request.app.state.settings
    own_origin = settings.public_origin if settings.app_env == "production" else _origin(str(request.base_url))
    allowed = {own_origin, *settings.allowed_origins}
    supplied = request.headers.get("origin") or request.headers.get("referer")
    if supplied and _origin(supplied) not in allowed:
        # Log the category, never the untrusted header, cookie, or request body.
        logging.getLogger(__name__).warning(
            "auth_origin_rejected",
            extra={"operation": "auth", "endpoint": "/api/auth", "error_category": "untrusted_origin"},
        )
        raise HTTPException(status_code=403, detail="Untrusted origin")


def require_json_body(request: Request) -> None:
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "application/json":
        raise HTTPException(status_code=415, detail="Content-Type must be application/json")


def _check_rate_limit(request: Request, action: str) -> None:
    client_ip = request.client.host if request.client else "unknown"
    limiter = request.app.state.auth_limiters[action]
    retry_after = limiter.retry_after(client_ip)
    if retry_after is not None:
        request.app.state.metrics.increment("auth_rate_limited")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests",
            headers={"Retry-After": str(retry_after)},
        )


def limit_registration(request: Request) -> None:
    _check_rate_limit(request, "register")


def require_registration_enabled(request: Request) -> None:
    settings = request.app.state.settings
    if not settings.registration_enabled and not settings.beta_invites_enabled:
        raise HTTPException(status_code=403, detail="Registration is closed")


def limit_login(request: Request) -> None:
    _check_rate_limit(request, "login")


def limit_forgot_password(request: Request) -> None:
    _check_rate_limit(request, "forgot")


def limit_reset_password(request: Request) -> None:
    _check_rate_limit(request, "reset")


def _set_auth_cookies(response: Response, token: str, settings: Settings) -> None:
    cookie_options = {
        "max_age": settings.auth_session_days * 86400,
        "secure": settings.cookie_secure,
        "samesite": settings.auth_cookie_samesite,
        "path": "/",
    }
    response.set_cookie(SESSION_COOKIE_NAME, token, httponly=True, **cookie_options)
    response.set_cookie(CSRF_COOKIE_NAME, csrf_token_for_session(token), httponly=False, **cookie_options)
    response.headers["Cache-Control"] = "no-store"


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_trusted_origin), Depends(require_registration_enabled),
                  Depends(require_json_body), Depends(limit_registration)],
)
async def register(
    payload: RegistrationRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> User:
    try:
        if request.app.state.settings.beta_invites_enabled:
            user = await register_invited_user(db, payload)
            request.app.state.metrics.increment("beta_invites_redeemed")
            return user
        return await register_user(db, payload)
    except InvalidInvitationError:
        request.app.state.metrics.increment("beta_invites_rejected")
        raise HTTPException(status_code=403, detail="Invalid or expired invitation") from None
    except DuplicateEmailError:
        raise HTTPException(status_code=409, detail="Email already registered") from None


@router.post(
    "/login",
    response_model=UserResponse,
    dependencies=[Depends(require_trusted_origin), Depends(require_json_body), Depends(limit_login)],
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> User:
    user = await authenticate_user(db, str(payload.email), payload.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    settings: Settings = request.app.state.settings
    token = await create_session(db, user, settings.auth_session_days)
    _set_auth_cookies(response, token, settings)
    return user


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(require_trusted_origin), Depends(require_json_body), Depends(limit_forgot_password)],
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    """Answer the same way whether or not the account exists."""

    settings: Settings = request.app.state.settings
    if not settings.password_reset_enabled:
        raise HTTPException(status_code=503, detail="Password reset by email is not available yet.")
    user = await find_reset_user(db, str(payload.email))
    if user and request.app.state.password_reset_email_limiter.retry_after(user.email) is None:
        # The link never uses the request's Host header, which a caller controls.
        origin = settings.public_origin or LOCAL_DEVELOPMENT_ORIGINS[0]
        # After "#", so the code stays out of server logs and referrers.
        link = f"{origin}/reset-password#{create_reset_token(settings.brevo_api_key, user)}"
        # Sent after the reply, so its timing does not reveal which addresses have accounts.
        background.add_task(send_password_reset, settings, user.email, link, RESET_MINUTES)
    return MessageResponse(message="If an account uses this email, a reset link is on its way.")


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(require_trusted_origin), Depends(require_json_body), Depends(limit_reset_password)],
)
async def choose_new_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    settings: Settings = request.app.state.settings
    try:
        if not settings.password_reset_enabled:
            raise InvalidResetLink
        await reset_password(db, settings.brevo_api_key, payload.token, payload.password)
    except InvalidResetLink:
        raise HTTPException(
            status_code=400, detail="This link has expired or was already used. Ask for a new one."
        ) from None
    return MessageResponse(message="Password changed")


@router.post(
    "/logout",
    response_model=MessageResponse,
    dependencies=[Depends(require_trusted_origin)],
)
async def logout(
    request: Request,
    response: Response,
    authenticated: AuthenticatedSession = Depends(require_csrf),
    db: AsyncSession = Depends(get_db_session),
) -> MessageResponse:
    await revoke_session(db, authenticated.session)
    settings: Settings = request.app.state.settings
    response.delete_cookie(
        SESSION_COOKIE_NAME, path="/", secure=settings.cookie_secure, samesite=settings.auth_cookie_samesite
    )
    response.delete_cookie(
        CSRF_COOKIE_NAME, path="/", secure=settings.cookie_secure, samesite=settings.auth_cookie_samesite
    )
    response.headers["Cache-Control"] = "no-store"
    return MessageResponse(message="Logged out")


@router.get("/me", response_model=UserResponse)
async def get_me(response: Response, user: User = Depends(require_current_user)) -> User:
    response.headers["Cache-Control"] = "no-store"
    return user
