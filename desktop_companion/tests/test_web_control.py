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
