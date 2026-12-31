"""FastAPI application entry point."""

import asyncio
import logging
from pathlib import Path
from time import perf_counter
from urllib.parse import urlsplit
from uuid import uuid4
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.requests import Request
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.ai.service import AIProviderTimeout, AIServiceError
from app.api.ai import router as ai_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.diagnostics import router as diagnostics_router
from app.api.desktop import router as desktop_router
from app.api.glossary import router as glossary_router
from app.api.meetings import router as meetings_router
from app.api.history import router as history_router
from app.api.groq_key import router as groq_key_router
from app.api.preferences import router as preferences_router
from app.api.profile import router as profile_router
from app.api.translation_sessions import router as translation_sessions_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.core.observability import OperationalMetrics, request_id_context
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.readiness import DatabaseReadiness
from app.db.session import DatabaseConfigurationError, get_engine
from app.desktop.relay import DesktopRelay
from app.desktop.authorization import DesktopAuthorizationCodes
from app.history.service import HistoryError
from app.glossary.service import GlossaryError
from app.ws.limits import ConnectionRegistry
from app.ws.translate import router as websocket_router
from app.api.ws_ticket import router as ws_ticket_router
from app.ws.tickets import WebSocketTickets


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Release pooled database connections during application shutdown."""

    try:
        yield
    finally:
        await application.state.database_readiness.aclose()
        if get_engine.cache_info().currsize:
            await get_engine().dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the HTTP application."""

    settings = settings or get_settings()
    settings.validate_deployment()
    configure_logging(settings.log_level)

    frontend_dir = Path(settings.frontend_dist_dir).resolve() if settings.frontend_dist_dir else None
    if frontend_dir and not (frontend_dir / "index.html").is_file():
        raise RuntimeError("FRONTEND_DIST_DIR must contain index.html")
    application = FastAPI(title=settings.app_name, lifespan=lifespan,
                          docs_url=None if frontend_dir else "/docs",
                          redoc_url=None if frontend_dir else "/redoc")
    application.state.settings = settings
    application.state.metrics = OperationalMetrics(
        settings.diagnostics_max_samples, settings.diagnostics_sample_window_seconds,
        settings.diagnostics_enabled,
    )
    # Opening a connection and running the query each have their own driver limit.
    application.state.database_readiness = DatabaseReadiness(
        settings.database_connect_timeout_seconds + settings.database_command_timeout_seconds
    )
    application.state.auth_limiters = {
        "login": SlidingWindowRateLimiter(settings.auth_login_rate_limit, settings.auth_rate_window_seconds),
        "register": SlidingWindowRateLimiter(settings.auth_register_rate_limit, settings.auth_rate_window_seconds),
        "forgot": SlidingWindowRateLimiter(5, settings.auth_rate_window_seconds),
        "reset": SlidingWindowRateLimiter(10, settings.auth_rate_window_seconds),
    }
    # Per address, so nobody can fill a person's inbox with reset emails.
    application.state.password_reset_email_limiter = SlidingWindowRateLimiter(3, 3600)
    application.state.ai_user_limiter = SlidingWindowRateLimiter(settings.ai_user_rate_limit, settings.ai_rate_window_seconds)
    application.state.ai_interim_limiter = SlidingWindowRateLimiter(max(1, settings.ai_user_rate_limit // 2), settings.ai_rate_window_seconds)
    application.state.websocket_connections = ConnectionRegistry(settings.ws_max_connections_per_user, settings.ws_max_connections_total)
    application.state.ai_provider_slots = asyncio.Semaphore(settings.ai_max_concurrent_provider_calls)
    application.state.meeting_limiter = SlidingWindowRateLimiter(settings.meeting_rate_limit, settings.meeting_rate_window_seconds)
    application.state.meeting_lock = asyncio.Lock()
    application.state.meeting_active = set()
    application.state.meeting_slots = asyncio.Semaphore(settings.meeting_max_concurrent_requests)
    application.state.desktop_relay = DesktopRelay()
    application.state.desktop_authorization = DesktopAuthorizationCodes()
    application.state.desktop_command_limiter = SlidingWindowRateLimiter(30, 60)
    application.state.desktop_exchange_limiter = SlidingWindowRateLimiter(10, 60)
    application.state.ws_tickets = WebSocketTickets()
    application.state.ws_ticket_slots = asyncio.Semaphore(16)
    application.state.ws_ticket_limiter = SlidingWindowRateLimiter(30, 60)

    @application.middleware("http")
    async def observe_http(request: Request, call_next):
        request_id = uuid4().hex
        context_token = request_id_context.set(request_id)
        started = perf_counter()
        status_code = 500
        try:
            raw_length = request.headers.get("content-length")
            if raw_length is not None:
                try:
                    length = int(raw_length)
                except ValueError:
                    status_code = 400
                    return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length"}, headers={"X-Request-ID": request_id})
                if length < 0 or length > settings.http_max_body_bytes:
                    status_code = 413
                    return JSONResponse(status_code=413, content={"detail": "Request body too large"}, headers={"X-Request-ID": request_id})
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        finally:
            duration_ms = max(0, int((perf_counter() - started) * 1000))
            metrics: OperationalMetrics = application.state.metrics
            metrics.increment("http_requests")
            if status_code >= 400:
                metrics.increment("http_errors")
            else:
                metrics.increment("http_successes")
            metrics.observe("http", duration_ms)
            route = request.scope.get("route")
            endpoint = getattr(route, "path", "unmatched")
            logging.getLogger(__name__).info(
                "http_request",
                extra={"operation": "http", "endpoint": endpoint, "status": status_code,
                       "duration_ms": duration_ms, "error_category": "http_error" if status_code >= 400 else "none"},
            )
            request_id_context.reset(context_token)

    @application.exception_handler(DatabaseConfigurationError)
    async def database_configuration_error_handler(
        _request: Request, _exc: DatabaseConfigurationError
    ) -> JSONResponse:
        return JSONResponse(status_code=503, content={"detail": "Database unavailable"})

    @application.exception_handler(AIServiceError)
    async def ai_service_error_handler(_request: Request, exc: AIServiceError) -> JSONResponse:
        application.state.metrics.increment("provider_timeouts" if isinstance(exc, AIProviderTimeout) else "provider_errors")
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.public_detail})

    @application.exception_handler(HistoryError)
    async def history_error_handler(_request: Request, exc: HistoryError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.public_detail})

    @application.exception_handler(GlossaryError)
    async def glossary_error_handler(_request: Request, exc: GlossaryError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.public_detail})

    @application.exception_handler(SQLAlchemyError)
    async def database_operation_error_handler(_request: Request, exc: SQLAlchemyError) -> JSONResponse:
        logging.getLogger(__name__).warning("Database operation failed (%s)", type(exc).__name__)
        return JSONResponse(status_code=503, content={"detail": "Database unavailable"})
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    if settings.app_env == "production":
        # Validate the Host header independently of Origin/CSRF. The public URL
        # is already checked by validate_deployment() above.
        application.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=list(dict.fromkeys(filter(None, [
                urlsplit(settings.public_origin).hostname,
                urlsplit(settings.backend_origin).hostname if settings.backend_origin else None,
            ]))),
            www_redirect=False,
        )
    application.include_router(health_router, prefix="/api")
    application.include_router(ws_ticket_router, prefix="/api")
    application.include_router(diagnostics_router, prefix="/api")
    application.include_router(desktop_router, prefix="/api")
    application.include_router(auth_router, prefix="/api")
    application.include_router(ai_router, prefix="/api")
    application.include_router(preferences_router, prefix="/api")
    application.include_router(profile_router, prefix="/api")
    application.include_router(groq_key_router, prefix="/api")
    application.include_router(glossary_router, prefix="/api")
    application.include_router(meetings_router, prefix="/api")
    application.include_router(translation_sessions_router, prefix="/api")
    application.include_router(history_router, prefix="/api")
    application.include_router(websocket_router)

    if frontend_dir:
        @application.get("/{path:path}", include_in_schema=False)
        async def frontend_page(path: str):
            # Serve built assets as files; SPA paths resolve to index.html.
            # Missing assets and API routes must never return a fake 200 page.
            candidate = (frontend_dir / path).resolve()
            if path.startswith(("api/", "ws/")) or path in {"api", "ws"}:
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            if not candidate.is_relative_to(frontend_dir):
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            if candidate.is_file():
                return FileResponse(candidate)
            if path.startswith("assets/") or "." in Path(path).name:
                return JSONResponse(status_code=404, content={"detail": "Not found"})
            return FileResponse(frontend_dir / "index.html")

    logging.getLogger(__name__).info(
        "TalkBuddy API initialized (%s); Groq translation model=%s",
        settings.app_env,
        settings.groq_translation_model,
    )
    return application


app = create_app()
