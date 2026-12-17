"""Split-origin deployment keeps browser cookies first-party and WSS one-use."""

import pytest
from pathlib import Path
from fastapi.testclient import TestClient
from pydantic import SecretStr
from starlette.websockets import WebSocketDisconnect

from app.auth.security import CSRF_COOKIE_NAME, SESSION_COOKIE_NAME
from app.core.config import Settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.session import DatabaseConfigurationError, database_connection_options
from app.main import create_app
from app.ws.tickets import WebSocketTickets
from tests.test_auth import AuthHarness, auth_harness  # noqa: F401
from tests.test_websocket import ws_harness  # noqa: F401


ORIGIN = {"origin": "http://testserver"}


def test_ticket_is_single_use_and_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    tickets = WebSocketTickets()
    ticket = tickets.issue("session-secret", "user-1")
    assert tickets.consume(ticket).session_token == "session-secret"
    assert tickets.consume(ticket) is None
    assert tickets.consume("invalid") is None
    superseded = tickets.issue("session-secret", "user-1")
    replacement = tickets.issue("session-secret", "user-1")
    assert tickets.consume(superseded) is None
    assert tickets.consume(replacement).user_id == "user-1"
    expiring = tickets.issue("session-secret", "user-1")
    orphan = tickets.issue("other-session", "user-2")
    import app.ws.tickets as ticket_module
    now = ticket_module.monotonic()
    monkeypatch.setattr(ticket_module, "monotonic", lambda: now + 31)
    assert tickets.consume(expiring) is None
    assert WebSocketTickets().consume(orphan) is None  # process restart


def test_ticket_requires_cookie_csrf_and_exact_origin(auth_harness: AuthHarness, caplog: pytest.LogCaptureFixture) -> None:
    app = auth_harness.client.app
    app.state.settings.ws_ticket_enabled = True
    assert auth_harness.client.post("/api/ws-ticket").status_code == 401
    auth_harness.register()
    auth_harness.login()
    assert auth_harness.client.post("/api/ws-ticket").status_code == 403
    csrf = auth_harness.client.cookies.get(CSRF_COOKIE_NAME)
    assert auth_harness.client.post("/api/ws-ticket", headers={"Origin": "https://evil.example", "X-CSRF-Token": csrf}).status_code == 403
    result = auth_harness.client.post("/api/ws-ticket", headers={"X-CSRF-Token": csrf})
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert result.json()["expires_in"] == 30
    assert result.json()["ticket"] not in caplog.text
    app.state.ws_ticket_limiter = SlidingWindowRateLimiter(1, 60)
    assert auth_harness.client.post("/api/ws-ticket", headers={"X-CSRF-Token": csrf}).status_code == 200
    limited = auth_harness.client.post("/api/ws-ticket", headers={"X-CSRF-Token": csrf})
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) >= 1


def test_ticket_ws_authenticates_before_start_and_cannot_be_reused(ws_harness: AuthHarness) -> None:
    auth_harness = ws_harness
    app = auth_harness.client.app
    app.state.settings.ws_ticket_enabled = True
    csrf = auth_harness.client.cookies.get(CSRF_COOKIE_NAME)
    ticket = auth_harness.client.post("/api/ws-ticket", headers={"X-CSRF-Token": csrf}).json()["ticket"]
    auth_harness.client.cookies.delete(SESSION_COOKIE_NAME)
    with auth_harness.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json({"type": "authenticate", "ticket": ticket})
        socket.send_json({"type": "start", "target_language": "fr", "audio_format": "wav"})
        assert socket.receive_json() == {"type": "ready", "target_language": "fr", "source_language": None, "audio_format": "wav"}
        socket.send_json({"type": "stop"})
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
        assert closed.value.code == 1000
    with auth_harness.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json({"type": "authenticate", "ticket": ticket})
        with pytest.raises(WebSocketDisconnect) as denied:
            socket.receive_json()
        assert denied.value.code == 1008


def test_ticket_cannot_bypass_origin_and_unconfigured_mode(auth_harness: AuthHarness) -> None:
    auth_harness.client.app.state.settings.ws_ticket_enabled = True
    with pytest.raises(WebSocketDisconnect) as denied:
        with auth_harness.client.websocket_connect("/ws/translate", headers={"origin": "https://evil.example"}):
            pass
    assert denied.value.code == 1008


def test_ticket_fails_after_logout_and_rejects_non_authentication_frame(auth_harness: AuthHarness) -> None:
    app = auth_harness.client.app
    app.state.settings.ws_ticket_enabled = True
    auth_harness.register()
    auth_harness.login()
    csrf = auth_harness.client.cookies.get(CSRF_COOKIE_NAME)
    first = auth_harness.client.post("/api/ws-ticket", headers={"X-CSRF-Token": csrf}).json()["ticket"]
    assert auth_harness.client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    with auth_harness.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json({"type": "authenticate", "ticket": first})
        with pytest.raises(WebSocketDisconnect) as revoked:
            socket.receive_json()
        assert revoked.value.code == 1008
    with auth_harness.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json({"type": "start", "target_language": "fr", "audio_format": "wav"})
        with pytest.raises(WebSocketDisconnect) as malformed:
            socket.receive_json()
        assert malformed.value.code == 1008


def test_ticket_is_rejected_when_issued_user_does_not_match_session(ws_harness: AuthHarness) -> None:
    ws_harness.client.app.state.settings.ws_ticket_enabled = True
    token = ws_harness.client.cookies.get(SESSION_COOKIE_NAME)
    ticket = ws_harness.client.app.state.ws_tickets.issue(token, "different-user")
    ws_harness.client.cookies.delete(SESSION_COOKIE_NAME)
    with ws_harness.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json({"type": "authenticate", "ticket": ticket})
        with pytest.raises(WebSocketDisconnect) as denied:
            socket.receive_json()
        assert denied.value.code == 1008
    ws_harness.ws_service.transcribe.assert_not_awaited()


def test_production_split_host_requires_exact_render_host_and_keeps_public_origin() -> None:
    production = Settings(_env_file=None, app_env="production",
                          public_origin="https://frontend.example", backend_origin="https://backend.example",
                          ws_ticket_enabled=True, database_tls_required=True,
                          database_url="postgresql+asyncpg://user:password@db.example/app",
                          groq_api_key=SecretStr("test-only-key"))
    with TestClient(create_app(production), base_url="https://backend.example") as client:
        assert client.get("/api/health/live").status_code == 200
        assert client.get("/api/ws-ticket").status_code == 405
    with TestClient(create_app(production), base_url="https://untrusted.example") as client:
        assert client.get("/api/health/live").status_code == 400
    with pytest.raises(RuntimeError, match="BACKEND_ORIGIN"):
        create_app(production.model_copy(update={"backend_origin": "http://localhost:8000"}))
    with pytest.raises(RuntimeError, match="database TLS"):
        create_app(production.model_copy(update={"database_tls_required": False}))


def test_neon_sslmode_is_removed_and_verified_tls_is_configured() -> None:
    url, options = database_connection_options(
        "postgresql+asyncpg://user:password@db.example/app?sslmode=require", True)
    assert "sslmode" not in url.query
    assert options["ssl"].verify_mode.name == "CERT_REQUIRED"
    assert options["ssl"].check_hostname is True
    with pytest.raises(DatabaseConfigurationError, match="sslmode"):
        database_connection_options("postgresql+asyncpg://user@db.example/app?sslmode=disable", True)
    with pytest.raises(DatabaseConfigurationError, match="channel_binding"):
        database_connection_options("postgresql+asyncpg://user@db.example/app?sslmode=require&channel_binding=require", True)


def test_optional_same_origin_frontend_serves_spa_without_masking_api(tmp_path: Path) -> None:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<title>TalkBuddy</title>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('app')", encoding="utf-8")
    app = create_app(Settings(_env_file=None, app_env="test", frontend_dist_dir=str(dist)))
    with TestClient(app) as client:
        assert client.get("/").status_code == 200
        assert client.get("/meeting-intelligence").text == "<title>TalkBuddy</title>"
        assert client.get("/assets/app.js").text == "console.log('app')"
        assert client.get("/assets/missing.js").status_code == 404
        assert client.get("/api/missing").status_code == 404
        assert client.get("/api/health/live").json() == {"status": "ok"}
        assert client.get("/docs").text == "<title>TalkBuddy</title>"


def test_same_origin_frontend_requires_built_assets(tmp_path: Path) -> None:
    with pytest.raises(RuntimeError, match="FRONTEND_DIST_DIR"):
        create_app(Settings(_env_file=None, app_env="test", frontend_dist_dir=str(tmp_path)))
