"""Focused regression coverage for Phase 28 production boundaries."""

import pytest
from types import SimpleNamespace
from unittest.mock import AsyncMock

from app.ai.schemas import TranslationResponse
from app.ai.service import get_ai_service
from app.auth.security import CSRF_COOKIE_NAME
from app.core.rate_limit import SlidingWindowRateLimiter
from tests.test_auth import AuthHarness, auth_harness  # noqa: F401 - isolated DB fixture
from fastapi.testclient import TestClient
from app.core.config import Settings
from app.db.session import get_db_session
from app.main import create_app


def test_http_body_limit_rejects_oversized_json_before_auth_or_parsing() -> None:
    app = create_app(Settings(_env_file=None, app_env="test", http_max_body_bytes=1024))
    with TestClient(app) as client:
        response = client.post("/api/auth/register", json={"data": "x" * 2048})
    assert response.status_code == 413
    assert response.json() == {"detail": "Request body too large"}
    assert len(response.headers["X-Request-ID"]) == 32


def test_http_body_limit_keeps_small_request_validation() -> None:
    app = create_app(Settings(_env_file=None, app_env="test", http_max_body_bytes=1024))

    async def unused_database():
        yield object()

    # Request validation must not depend on a developer's DATABASE_URL.
    app.dependency_overrides[get_db_session] = unused_database
    with TestClient(app) as client:
        response = client.post("/api/auth/register", json={})
    assert response.status_code == 422


def test_wildcard_credentialed_cors_is_rejected_in_development_too() -> None:
    with pytest.raises(RuntimeError, match="Wildcard credentialed CORS"):
        create_app(Settings(_env_file=None, app_env="development", cors_origins=["*"]))


def test_rest_ai_requests_are_bounded_per_authenticated_user(auth_harness: AuthHarness) -> None:
    auth_harness.register()
    auth_harness.login()
    app = auth_harness.client.app
    app.state.ai_user_limiter = SlidingWindowRateLimiter(1, 60)
    fake = SimpleNamespace(translate=AsyncMock(return_value=TranslationResponse(
        original_text="Hello", translated_text="नमस्ते", target_language="hi",
    )))
    app.dependency_overrides[get_ai_service] = lambda: fake
    headers = {"X-CSRF-Token": auth_harness.client.cookies.get(CSRF_COOKIE_NAME)}
    payload = {"text": "Hello", "target_language": "hi"}
    first = auth_harness.client.post("/api/ai/translate", json=payload, headers=headers)
    second = auth_harness.client.post("/api/ai/translate", json=payload, headers=headers)
    assert first.status_code == 200
    assert second.status_code == 429
    assert int(second.headers["Retry-After"]) >= 1
    assert fake.translate.await_count == 1
