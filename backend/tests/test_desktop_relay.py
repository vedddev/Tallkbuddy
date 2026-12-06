"""Desktop relay commands are bounded, user-scoped and authenticated."""

import pytest

import app.desktop.relay as relay_module
from app.desktop.relay import DesktopRelay, RelayError
from tests.test_auth import auth_harness  # noqa: F401 - reuse isolated TestClient fixture


def test_relay_bounds_queue_and_requires_lease_proof():
    relay = DesktopRelay()
    proof = relay.register("user-a")
    assert not relay.status("user-b")["available"]
    with pytest.raises(RelayError):
        relay.next("user-b", **{"lease_id": proof["lease_id"], "secret": proof["lease_secret"]})
    with pytest.raises(RelayError):
        relay.next("user-a", proof["lease_id"], "wrong")
    relay.heartbeat("user-a", proof["lease_id"], proof["lease_secret"], "idle", "system", "hi", False)
    relay.request("user-a", "start", "system", "hi")
    with pytest.raises(RelayError, match="already active"):
        relay.request("user-a", "start", "system", "hi")
    command = relay.next("user-a", proof["lease_id"], proof["lease_secret"])
    assert command["action"] == "start"
    assert relay.next("user-a", proof["lease_id"], proof["lease_secret"]) is None
    with pytest.raises(RelayError, match="already active"):
        relay.request("user-a", "start", "system", "hi")
    relay.acknowledge("user-a", proof["lease_id"], proof["lease_secret"], command["id"])
    relay.unregister("user-a", proof["lease_id"], proof["lease_secret"])
    assert not relay.status("user-a")["available"]


def test_relay_queue_rejects_overflow_without_dropping_existing_commands():
    relay = DesktopRelay()
    proof = relay.register("user-a")
    for _ in range(8):
        relay.request("user-a", "stop", None, None)
    with pytest.raises(RelayError, match="queue is full"):
        relay.request("user-a", "pause", None, None)
    first = relay.next("user-a", proof["lease_id"], proof["lease_secret"])
    assert first["action"] == "stop"


def test_desktop_presence_expires_and_discards_stale_commands(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(relay_module, "monotonic", lambda: now[0])
    relay = DesktopRelay()
    relay.register("user-a")
    relay.request("user-a", "stop", None, None)
    now[0] += 16
    assert not relay.status("user-a")["available"]
    with pytest.raises(RelayError, match="not connected"):
        relay.request("user-a", "start", "system", "hi")


def test_desktop_api_requires_auth_csrf_and_matching_lease(auth_harness):
    client = auth_harness.client
    assert client.get("/api/desktop/status").status_code == 401
    assert client.post("/api/desktop/request", json={"action": "stop"}).status_code == 401
    auth_harness.register()
    auth_harness.login()
    csrf = client.cookies.get("talkbuddy_csrf")
    assert client.post("/api/desktop/register").status_code == 403
    assert client.post("/api/desktop/register", headers={
        "X-CSRF-Token": csrf, "Origin": "https://attacker.example",
    }).status_code == 403
    response = client.post("/api/desktop/register", headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"})
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    proof = response.json()
    assert "lease_secret" in proof
    assert "lease_secret" not in client.get("/api/desktop/status").text
    assert client.post("/api/desktop/heartbeat", headers={"X-CSRF-Token": csrf}, json={
        **proof, "state": "idle", "source": "system", "target": "hi", "capture_active": False,
    }).status_code == 200
    assert client.post("/api/desktop/request", headers={"X-CSRF-Token": csrf}, json={
        "action": "start", "source": "system", "target": "invalid",
    }).status_code == 422
    assert client.post("/api/desktop/request", headers={"X-CSRF-Token": csrf}, json={
        "action": "stop", "source": "system",
    }).status_code == 422
    assert client.post("/api/desktop/request", headers={"X-CSRF-Token": csrf}, json={
        "action": "start", "source": "system", "target": "hi",
    }).status_code == 200
    command = client.post("/api/desktop/next", headers={"X-CSRF-Token": csrf}, json=proof).json()["command"]
    assert command["action"] == "start"
    assert client.post("/api/desktop/next", headers={"X-CSRF-Token": csrf}, json={
        **proof, "lease_secret": "x" * 40,
    }).status_code == 404
    assert client.post("/api/desktop/ack", headers={"X-CSRF-Token": csrf}, json={
        **proof, "command_id": command["id"],
    }).status_code == 200
