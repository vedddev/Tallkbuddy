"""Privacy-scoped diagnostics. Process aggregates require explicit development access."""

from fastapi import APIRouter, Depends, HTTPException, Request

from app.auth.dependencies import AuthenticatedSession, require_authenticated_session


router = APIRouter(prefix="/diagnostics", tags=["diagnostics"])


@router.get("/session")
async def session_diagnostics(
    request: Request, _authenticated: AuthenticatedSession = Depends(require_authenticated_session)
) -> dict[str, object]:
    """Only safe current-session state; process metrics are never user-scoped."""

    return {
        "scope": "session", "authenticated": True,
        "diagnostics_enabled": request.app.state.settings.diagnostics_enabled,
        "metrics": None,
    }


@router.get("/system")
async def system_diagnostics(
    request: Request, _authenticated: AuthenticatedSession = Depends(require_authenticated_session)
) -> dict[str, object]:
    settings = request.app.state.settings
    if settings.app_env == "production" or not settings.diagnostics_system_enabled:
        raise HTTPException(status_code=404, detail="Not found")
    key = settings.groq_api_key.get_secret_value() if settings.groq_api_key else ""
    return {
        "scope": "process", "metrics": request.app.state.metrics.snapshot(),
        "providers": {
            "groq": "configured_unverified" if key and not key.startswith("replace-with-") else "unavailable",
            "azure_tts": "disabled" if not settings.azure_tts_enabled else "configured_unverified",
        },
    }
