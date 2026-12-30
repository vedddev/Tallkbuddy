"""Health-check route."""

from typing import Literal
import logging

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from app.db.readiness import DatabaseNotReady, DatabaseReadiness


router = APIRouter(tags=["health"])
logger = logging.getLogger(__name__)


class HealthResponse(BaseModel):
    status: Literal["ok"]


@router.get("/health", response_model=HealthResponse)
@router.get("/health/live", response_model=HealthResponse)
def get_health() -> HealthResponse:
    """Report that the application is running."""

    return HealthResponse(status="ok")


@router.get("/health/db", response_model=HealthResponse)
async def get_database_health(request: Request) -> HealthResponse:
    """Check database connectivity without exposing connection details."""

    readiness: DatabaseReadiness = request.app.state.database_readiness
    try:
        await readiness.check(request.app.state.settings.health_check_timeout_seconds)
    except DatabaseNotReady as exc:
        logger.warning("Database health check failed (%s)", exc.category)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        ) from None
    return HealthResponse(status="ok")


@router.get("/health/ready", response_model=HealthResponse)
async def get_readiness(request: Request) -> HealthResponse:
    """Ready only when the required PostgreSQL dependency responds."""

    return await get_database_health(request)
