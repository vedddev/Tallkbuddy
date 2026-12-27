"""Privacy and bounded-statistics regression tests for process observability."""

import asyncio
import json
import logging
import wave
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from app.auth.dependencies import require_authenticated_session
from app.ai.service import AIService
from app.api.meetings import _admit
from app.core.config import Settings
from app.core.observability import OperationalMetrics, SafeJsonFormatter
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db import session as database_session
from app.db.session import DatabaseConfigurationError, get_db_session
from app.main import create_app
from app.auth.security import SESSION_COOKIE_NAME
from sqlalchemy.exc import SQLAlchemyError


def test_rolling_metrics_are_bounded_and_empty_values_are_unavailable() -> None:
    metrics = OperationalMetrics(max_samples=3, window_seconds=10)
    assert metrics.snapshot()["rolling"]["stt"]["p50_ms"] is None
    for value in (10, 20, 30, 40):
        metrics.observe("stt", value)
    row = metrics.snapshot()["rolling"]["stt"]
    assert row == {
        "samples": 3, "average_ms": 30, "min_ms": 20, "max_ms": 40,
        "p50_ms": 30, "p95_ms": 39, "p99_ms": 39.8,
    }
    assert sum(metrics.snapshot()["histograms"]["stt"]) == 4
    with pytest.raises(ValueError):
        OperationalMetrics(max_samples=0)
    disabled = OperationalMetrics(enabled=False)
    disabled.increment("http_requests")
    disabled.observe("http", 12)
    assert disabled.snapshot()["counts"] == {}


def test_diagnostics_require_auth_and_hide_process_metrics_by_default() -> None:
    app = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    with TestClient(app) as client:
        assert client.get("/api/diagnostics/session").status_code == 401
        assert client.get("/api/diagnostics/system").status_code == 401
        app.dependency_overrides[require_authenticated_session] = lambda: object()
        session = client.get("/api/diagnostics/session")
        system = client.get("/api/diagnostics/system")
    assert session.status_code == 200
    assert session.json() == {"scope": "session", "authenticated": True, "diagnostics_enabled": True, "metrics": None}
    assert system.status_code == 404
    assert "user" not in str(session.json())


def test_missing_cookie_does_not_open_database_session(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = 0

    def unavailable_sessionmaker():
        nonlocal calls
        calls += 1
        raise DatabaseConfigurationError("private database configuration")

    monkeypatch.setattr("app.db.session.get_sessionmaker", unavailable_sessionmaker)
    app = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    with TestClient(app) as client:
        for path in ("/api/auth/me", "/api/diagnostics/session", "/api/diagnostics/system"):
            response = client.get(path)
            assert response.status_code == 401
            assert response.json() == {"detail": "Not authenticated"}
    assert calls == 0


def test_present_cookie_reports_database_configuration_failure_safely(monkeypatch: pytest.MonkeyPatch) -> None:
    def unavailable_sessionmaker():
        raise DatabaseConfigurationError("private database configuration")

    monkeypatch.setattr("app.db.session.get_sessionmaker", unavailable_sessionmaker)
    app = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    with TestClient(app) as client:
        client.cookies.set(SESSION_COOKIE_NAME, "invalid-token")
        response = client.get("/api/diagnostics/session")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert "private" not in response.text


def test_database_failure_during_session_lookup_is_sanitized() -> None:
    async def broken_session():
        raise SQLAlchemyError("private connection detail")
        yield  # Make this a dependency generator without creating a real connection.

    app = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    app.dependency_overrides[get_db_session] = broken_session
    with TestClient(app) as client:
        client.cookies.set(SESSION_COOKIE_NAME, "invalid-token")
        response = client.get("/api/diagnostics/session")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert "private" not in response.text


def test_session_lookup_database_error_is_sanitized(monkeypatch: pytest.MonkeyPatch) -> None:
    async def isolated_session():
        yield object()

    monkeypatch.setattr(
        "app.auth.dependencies.find_active_session",
        AsyncMock(side_effect=SQLAlchemyError("private query detail")),
    )
    app = create_app(Settings(_env_file=None, app_env="test", database_url=None))
    app.dependency_overrides[get_db_session] = isolated_session
    with TestClient(app) as client:
        client.cookies.set(SESSION_COOKIE_NAME, "invalid-token")
        response = client.get("/api/diagnostics/session")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert "private" not in response.text


def test_explicit_development_system_metrics_have_no_secrets() -> None:
    app = create_app(Settings(_env_file=None, app_env="test", diagnostics_system_enabled=True,
                              groq_api_key="gsk_example_secret", database_url=None))
    app.dependency_overrides[require_authenticated_session] = lambda: object()
    with TestClient(app) as client:
        response = client.get("/api/diagnostics/system")
    assert response.status_code == 200
    assert response.json()["scope"] == "process"
    assert response.json()["providers"]["groq"] == "configured_unverified"
    assert "gsk_example_secret" not in response.text
    assert "database_url" not in response.text


def test_production_rejects_system_diagnostics_setting() -> None:
    with pytest.raises(RuntimeError, match="system diagnostics"):
        Settings(_env_file=None, app_env="production", diagnostics_system_enabled=True).validate_deployment()


def test_liveness_alias_and_database_timeout_are_safe(monkeypatch: pytest.MonkeyPatch) -> None:
    app = create_app(Settings(_env_file=None, app_env="test", health_check_timeout_seconds=0.1,
                              database_url=None))

    class SlowSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def execute(self, _statement):
            await asyncio.sleep(1)

    monkeypatch.setattr(database_session, "get_sessionmaker", lambda: SlowSession)
    with TestClient(app) as client:
        assert client.get("/api/health/live").json() == {"status": "ok"}
        response = client.get("/api/health/ready")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


def test_provider_usage_records_only_returned_tokens_and_audio_duration() -> None:
    metrics = OperationalMetrics()
    transcript = SimpleNamespace(text="Hello", language="English", duration=1.25)
    translated = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="Namaste"), finish_reason="stop")],
        usage=SimpleNamespace(prompt_tokens=12, completion_tokens=4),
    )
    client = SimpleNamespace(
        audio=SimpleNamespace(transcriptions=SimpleNamespace(create=AsyncMock(return_value=transcript))),
        chat=SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(return_value=translated))),
    )
    service = AIService(client, Settings(_env_file=None), metrics=metrics)
    output = BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(16000)
        writer.writeframes(b"\0" * 32000)

    async def exercise():
        await service.transcribe(output.getvalue(), "audio.wav")
        await service.translate("Hello", "hi")

    asyncio.run(exercise())
    snapshot = metrics.snapshot()
    assert snapshot["counts"]["stt_requests"] == 1
    assert snapshot["counts"]["stt_successes"] == 1
    assert snapshot["counts"]["translation_successes"] == 1
    assert snapshot["counts"]["provider_input_tokens"] == 12
    assert snapshot["counts"]["provider_output_tokens"] == 4
    assert snapshot["rolling"]["stt_audio"]["average_ms"] == 1250
    assert snapshot["rolling"]["stt_audio_submitted"]["average_ms"] == 1000


def test_structured_logs_redact_bearer_email_and_line_breaks() -> None:
    record = logging.LogRecord("app.audit", logging.WARNING, __file__, 1,
                               "failed for person@example.com Authorization: Bearer secret-token\nnext-line", (), None)
    payload = json.loads(SafeJsonFormatter().format(record))
    encoded = json.dumps(payload)
    assert payload["component"] == "audit"
    assert "person@example.com" not in encoded
    assert "secret-token" not in encoded
    assert "\n" not in payload["event"]


def test_meeting_capacity_is_bounded_and_released() -> None:
    state = SimpleNamespace(meeting_limiter=SlidingWindowRateLimiter(10, 60),
                            meeting_lock=asyncio.Lock(), meeting_active=set(),
                            meeting_slots=asyncio.Semaphore(1), metrics=OperationalMetrics())
    request = SimpleNamespace(app=SimpleNamespace(state=state))

    async def exercise():
        async with _admit(request, "user", "summary", "one"):
            with pytest.raises(Exception) as caught:
                async with _admit(request, "user", "ask", "two"):
                    pass
            assert getattr(caught.value, "status_code", None) == 503
        async with _admit(request, "user", "ask", "two"):
            assert state.meeting_active

    asyncio.run(exercise())
    assert state.meeting_active == set()
    assert state.metrics.snapshot()["counts"]["queue_overflows"] == 1
