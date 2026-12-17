"""One-time desktop account handoff uses the existing browser session."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from starlette.websockets import WebSocketDisconnect
import pytest

from app.auth.security import hash_session_token
from app.db.models import UserSession
from app.desktop.authorization import DesktopAuthorizationCodes
from tests.test_auth import auth_harness  # noqa: F401


def test_code_is_single_use_bounded_and_expires(monkeypatch):
    import app.desktop.authorization as module
    now = [10.0]
    monkeypatch.setattr(module, "monotonic", lambda: now[0])
    codes = DesktopAuthorizationCodes()
    first = codes.issue("user-a", "session-a")
    assert codes.consume(first).user_id == "user-a"
    assert codes.consume(first) is None
    second = codes.issue("user-a", "session-a")
    now[0] += 61
    assert codes.consume(second) is None


def test_authorization_requires_browser_auth_and_csrf(auth_harness):
    client = auth_harness.client
    assert client.post("/api/desktop/authorize").status_code == 401
    auth_harness.register()
    auth_harness.login()
    assert client.post("/api/desktop/authorize").status_code == 403
    csrf = client.cookies.get("talkbuddy_csrf")
    assert client.post("/api/desktop/authorize", headers={
        "Origin": "https://attacker.example", "X-CSRF-Token": csrf,
    }).status_code == 403


def test_exchange_creates_separate_desktop_session_and_rejects_replay(auth_harness):
    client = auth_harness.client
    auth_harness.register()
    auth_harness.login()
    csrf = client.cookies.get("talkbuddy_csrf")
    authorization = client.post("/api/desktop/authorize", headers={"X-CSRF-Token": csrf})
    assert authorization.status_code == 200
    assert authorization.headers["Cache-Control"] == "no-store"
    code = authorization.json()["code"]
    assert code not in client.get("/api/desktop/status").text
    exchanged = client.post("/api/desktop/exchange", json={"code": code})
    assert exchanged.status_code == 200, exchanged.text
    assert exchanged.headers["Cache-Control"] == "no-store"
    token = exchanged.json()["session_token"]
    assert token != client.cookies.get("talkbuddy_session")
    assert len(exchanged.json()["csrf_token"]) == 64
    assert client.post("/api/desktop/exchange", json={"code": code}).status_code == 401


def test_revoked_browser_session_cannot_authorize_desktop(auth_harness):
    client = auth_harness.client
    auth_harness.register()
    auth_harness.login()
    csrf = client.cookies.get("talkbuddy_csrf")
    code = client.post("/api/desktop/authorize", headers={"X-CSRF-Token": csrf}).json()["code"]
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    assert client.post("/api/desktop/exchange", json={"code": code}).status_code == 401


def test_website_logout_revokes_its_linked_desktop_session(auth_harness):
    client = auth_harness.client
    auth_harness.register()
    auth_harness.login()
    browser_token = client.cookies.get("talkbuddy_session")
    csrf = client.cookies.get("talkbuddy_csrf")
    code = client.post("/api/desktop/authorize", headers={"X-CSRF-Token": csrf}).json()["code"]
    desktop_session = client.post("/api/desktop/exchange", json={"code": code}).json()
    desktop_token = desktop_session["session_token"]
    client.cookies.set("talkbuddy_session", desktop_token)
    assert client.get("/api/desktop/status").status_code == 200
    assert client.post("/api/desktop/authorize", headers={
        "X-CSRF-Token": desktop_session["csrf_token"],
    }).status_code == 403
    client.cookies.set("talkbuddy_session", browser_token)
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    client.cookies.set("talkbuddy_session", desktop_token)
    assert client.get("/api/desktop/status").status_code == 401
    assert client.post("/api/desktop/register", headers={"X-CSRF-Token":
        client.cookies.get("talkbuddy_csrf") or "invalid"}).status_code == 401


def test_linked_desktop_session_expires_with_parent(auth_harness):
    client = auth_harness.client
    auth_harness.register()
    auth_harness.login()
    browser_token = client.cookies.get("talkbuddy_session")
    csrf = client.cookies.get("talkbuddy_csrf")
    code = client.post("/api/desktop/authorize", headers={"X-CSRF-Token": csrf}).json()["code"]
    desktop_token = client.post("/api/desktop/exchange", json={"code": code}).json()["session_token"]

    async def expire_parent():
        async with auth_harness.sessionmaker() as db:
            parent = await db.scalar(select(UserSession).where(
                UserSession.token_hash == hash_session_token(browser_token)))
            child = await db.scalar(select(UserSession).where(
                UserSession.token_hash == hash_session_token(desktop_token)))
            assert child.parent_session_id == parent.id
            assert child.expires_at <= parent.expires_at
            parent.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            await db.commit()

    client.portal.call(expire_parent)
    client.cookies.set("talkbuddy_session", desktop_token)
    assert client.get("/api/desktop/status").status_code == 401


def test_active_desktop_socket_closes_after_website_logout(auth_harness):
    client = auth_harness.client
    auth_harness.register()
    auth_harness.login()
    browser_token = client.cookies.get("talkbuddy_session")
    csrf = client.cookies.get("talkbuddy_csrf")
    code = client.post("/api/desktop/authorize", headers={"X-CSRF-Token": csrf}).json()["code"]
    desktop_token = client.post("/api/desktop/exchange", json={"code": code}).json()["session_token"]
    client.cookies.set("talkbuddy_session", desktop_token)
    with client.websocket_connect("/ws/translate", headers={"Origin": "http://testserver"}) as socket:
        socket.send_json({"type": "ping"})
        assert socket.receive_json()["code"] == "invalid_state"
        client.cookies.set("talkbuddy_session", browser_token)
        assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
        socket.send_json({"type": "ping"})
        assert socket.receive_json()["code"] == "session_invalid"
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
        assert closed.value.code == 1008
