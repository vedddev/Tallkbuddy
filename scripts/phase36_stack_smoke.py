"""HTTP and WebSocket smoke checks for a disposable CI Compose stack only."""

from __future__ import annotations

import json
import os
import secrets

import httpx
from websockets.exceptions import InvalidStatus
from websockets.sync.client import connect


def main() -> None:
    if os.getenv("TALKBUDDY_CI_EPHEMERAL") != "1" or os.getenv("GITHUB_ACTIONS") != "true":
        raise RuntimeError("Refusing to create a test account outside a disposable CI stack")
    origin = "http://127.0.0.1:8080"
    ws_url = "ws://127.0.0.1:8080/ws/translate"
    # Pydantic EmailStr rejects .invalid; example.com is reserved for examples.
    email = f"phase36-{secrets.token_hex(8)}@example.com"
    password = secrets.token_urlsafe(24)

    with httpx.Client(base_url=origin, timeout=10, follow_redirects=False) as client:
        assert client.get("/").status_code == 200
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health/ready").status_code == 200
        assert client.get("/api/auth/me").status_code == 401
        headers = {"Origin": origin}
        registered = client.post("/api/auth/register", json={
            "name": "Phase 36 disposable account", "email": email, "password": password,
        }, headers=headers)
        assert registered.status_code == 201, f"registration status {registered.status_code}"
        signed_in = client.post("/api/auth/login", json={
            "email": email, "password": password,
        }, headers=headers)
        assert signed_in.status_code == 200, f"login status {signed_in.status_code}"
        assert client.get("/api/auth/me").status_code == 200
        cookie = client.cookies.get("talkbuddy_session")
        csrf = client.cookies.get("talkbuddy_csrf")
        assert cookie and csrf
        assert "httponly" in signed_in.headers.get("set-cookie", "").lower()

        csrf_rejected = client.post("/api/auth/logout", headers=headers)
        assert csrf_rejected.status_code == 403

        try:
            with connect(ws_url, origin=origin, open_timeout=5):
                raise AssertionError("Unauthenticated WebSocket was accepted")
        except InvalidStatus as exc:
            assert exc.response.status_code == 403

        cookie_header = {"Cookie": f"talkbuddy_session={cookie}"}
        try:
            with connect(ws_url, origin="https://untrusted.invalid", additional_headers=cookie_header, open_timeout=5):
                raise AssertionError("Untrusted WebSocket Origin was accepted")
        except InvalidStatus as exc:
            assert exc.response.status_code == 403

        with connect(ws_url, origin=origin, additional_headers=cookie_header, open_timeout=5) as socket:
            socket.send(json.dumps({
                "type": "start", "target_language": "hi", "source_language": None,
                "audio_format": "wav", "save_history": False, "synthesize_speech": False,
            }))
            ready = json.loads(socket.recv(timeout=10))
            assert ready == {
                "type": "ready", "target_language": "hi",
                "source_language": None, "audio_format": "wav",
            }
            socket.send(json.dumps({"type": "stop"}))

        logged_out = client.post("/api/auth/logout", headers={**headers, "X-CSRF-Token": csrf})
        assert logged_out.status_code == 200
        assert client.get("/api/auth/me").status_code == 401

    print("Disposable container stack: frontend, health, registration, login, CSRF, WebSocket Origin, start/stop, logout PASS")


if __name__ == "__main__":
    main()
