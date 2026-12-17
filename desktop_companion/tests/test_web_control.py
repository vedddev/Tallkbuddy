"""Website command polling uses existing desktop cookies and no real network."""

import os
import time

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
pytest.importorskip("PySide6")

from PySide6.QtWidgets import QApplication

import desktop_companion.web_control as control_module


def test_authenticated_worker_receives_one_command_and_releases_lease(monkeypatch):
    app = QApplication.instance() or QApplication([])
    calls = []

    class Response:
        status_code = 200
        def __init__(self, data): self.data = data
        def json(self): return self.data

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["headers"]["X-CSRF-Token"] == "test-csrf"
            assert kwargs["cookies"]["talkbuddy_session"] == "test-session"
        def __enter__(self): return self
        def __exit__(self, *_args): return None
        def post(self, path, json):
            calls.append((path, json))
            if path.endswith("/register"):
                return Response({"lease_id": "a" * 32, "lease_secret": "b" * 40})
            if path.endswith("/next"):
                return Response({"command": {"id": "c" * 32, "action": "pause"}} if sum(
                    item[0].endswith("/next") for item in calls) == 1 else {"command": None})
            return Response({"ok": True})

    monkeypatch.setattr(control_module.httpx, "Client", Client)
    worker = control_module.DesktopWebControl("http://127.0.0.1:8000", "test-session", "test-csrf")
    received = []
    worker.command.connect(lambda value: received.append(value))
    worker.start()
    deadline = time.monotonic() + 5
    while not received and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.01)
    assert received == [{"id": "c" * 32, "action": "pause"}]
    worker.acknowledge(received[0]["id"])
    deadline = time.monotonic() + 5
    while not any(path.endswith("/ack") for path, _ in calls) and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.01)
    assert any(path.endswith("/ack") for path, _ in calls)
    worker.request_stop()
    assert worker.wait(3000)
    assert any(path.endswith("/unregister") for path, _ in calls)
    assert worker._session_cookie == worker._csrf_cookie == ""


def test_backend_restart_restores_relay_without_replaying_commands(monkeypatch):
    app = QApplication.instance() or QApplication([])
    calls = []
    worker = control_module.DesktopWebControl("https://backend.example", "session", "csrf")

    class Response:
        def __init__(self, status, data):
            self.status_code, self.data = status, data
        def json(self): return self.data

    class Client:
        def __init__(self, **_kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *_args): return None
        def post(self, path, json):
            calls.append(path)
            if path.endswith("/register"):
                return Response(200, {"lease_id": "a" * 32, "lease_secret": "b" * 40})
            if path.endswith("/heartbeat") and calls.count(path) == 1:
                return Response(404, {})
            if path.endswith("/next"):
                worker.request_stop()
                return Response(200, {"command": None})
            return Response(200, {"ok": True})

    monkeypatch.setattr(control_module.httpx, "Client", Client)
    worker.run()
    assert calls.count("/api/desktop/register") == 2
    assert calls.count("/api/desktop/next") == 1
    assert worker._session_cookie == worker._csrf_cookie == ""


def test_expired_desktop_session_does_not_retry_registration(monkeypatch):
    app = QApplication.instance() or QApplication([])
    calls = []
    worker = control_module.DesktopWebControl("https://backend.example", "session", "csrf")

    class Response:
        def __init__(self, status, data): self.status_code, self.data = status, data
        def json(self): return self.data

    class Client:
        def __init__(self, **_kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *_args): return None
        def post(self, path, json):
            calls.append(path)
            if path.endswith("/register"):
                return Response(200, {"lease_id": "a" * 32, "lease_secret": "b" * 40})
            return Response(401, {})

    monkeypatch.setattr(control_module.httpx, "Client", Client)
    messages = []
    revoked = []
    worker.unavailable.connect(messages.append)
    worker.authentication_lost.connect(lambda: revoked.append(True))
    worker.run()
    app.processEvents()
    assert calls.count("/api/desktop/register") == 1
    assert revoked
    assert worker._session_cookie == worker._csrf_cookie == ""


def test_idle_polling_renews_lease_without_redundant_heartbeats(monkeypatch):
    app = QApplication.instance() or QApplication([])
    worker = control_module.DesktopWebControl("https://backend.example", "session", "csrf")
    calls = []

    class Response:
        status_code = 200
        def __init__(self, data): self.data = data
        def json(self): return self.data

    class Client:
        def __init__(self, **_kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *_args): return None
        def post(self, path, json):
            calls.append(path)
            if path.endswith("/register"):
                return Response({"lease_id": "a" * 32, "lease_secret": "b" * 40})
            if path.endswith("/next") and calls.count(path) == 4:
                worker.request_stop()
            return Response({"command": None})

    monkeypatch.setattr(control_module.httpx, "Client", Client)
    monkeypatch.setattr(worker._stop, "wait", lambda _seconds: False)
    worker.run()
    app.processEvents()
    assert calls.count("/api/desktop/next") == 4
    assert calls.count("/api/desktop/heartbeat") == 1
    assert calls.count("/api/desktop/unregister") == 1
