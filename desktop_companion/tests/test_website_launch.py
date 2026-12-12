"""Protocol handoff carries no credentials; desktop exchanges a one-time code."""

import pytest
from types import SimpleNamespace

from desktop_companion.launch import parse_connect_uri, protocol_command
from desktop_companion.auth import DesktopAuth
from desktop_bridge.live_client import LiveClientError


def test_protocol_uri_contains_only_a_valid_backend_origin():
    assert parse_connect_uri("talkbuddy://connect?server=http%3A%2F%2F127.0.0.1%3A8000") == "http://127.0.0.1:8000"
    assert "--connect" in protocol_command()
    for uri in (
        "talkbuddy://connect?code=secret&server=http%3A%2F%2F127.0.0.1%3A8000",
        "talkbuddy://connect?server=http%3A%2F%2Fevil.example",
        "talkbuddy://connect?server=https%3A%2F%2Fexample.com&server=https%3A%2F%2Fother.com",
        "talkbuddy://other?server=https%3A%2F%2Fexample.com",
        "talkbuddy://connect?server=https%3A%2F%2Fexample.com%2Fapi",
    ):
        with pytest.raises(ValueError):
            parse_connect_uri(uri)


def test_development_protocol_uses_pythonw_when_available(monkeypatch, tmp_path):
    import desktop_companion.launch as launch
    scripts = tmp_path / "Scripts"
    scripts.mkdir()
    python = scripts / "python.exe"
    windowed = scripts / "pythonw.exe"
    python.touch()
    windowed.touch()
    monkeypatch.setattr(launch, "os", SimpleNamespace(name="nt"))
    monkeypatch.setattr(launch, "sys", SimpleNamespace(executable=str(python), frozen=False))
    command = launch.protocol_command()
    assert str(windowed) in command
    assert "--connect" in command
    assert "code=" not in command


def test_local_handoff_only_delivers_valid_origin():
    import os
    import subprocess
    import sys
    pytest.importorskip("PySide6")
    # Previous Qt window fixtures quit their QApplication. Use a fresh process
    # so this checks an actual local socket with a running event loop.
    script = """
import uuid
import sys
from PySide6.QtCore import QCoreApplication, QProcess, QTimer
import desktop_companion.single_instance as single
app = QCoreApplication([])
single.SOCKET_NAME = 'TalkBuddy-test-' + uuid.uuid4().hex
received = []
receiver = single.LaunchReceiver(received.append, lambda: received.append('open'))
sender_code = '''import sys
import desktop_companion.single_instance as single
single.SOCKET_NAME = sys.argv[1]
sys.exit(0 if single.forward_to_running(sys.argv[2]) else 1)'''
sender = QProcess()
sender.setProgram(sys.executable)
sender.setArguments(['-c', sender_code, single.SOCKET_NAME,
    'talkbuddy://connect?server=http%3A%2F%2F127.0.0.1%3A8000'])
sender.finished.connect(app.quit)
def start_sender():
    sender.start()
# A protocol launch is a separate process; a sender thread sharing this Qt
# process can block the receiver's event loop while waiting for its own ACK.
QTimer.singleShot(0, start_sender)
QTimer.singleShot(5000, app.quit)
app.exec()
if sender.state() != QProcess.ProcessState.NotRunning:
    sender.kill()
    sender.waitForFinished(1000)
sender_stderr = bytes(sender.readAllStandardError()).decode('utf-8', errors='replace')
receiver.close()
assert received == ['http://127.0.0.1:8000'], (received, sender.exitCode(), sender_stderr)
assert sender.exitCode() == 0, sender_stderr
"""
    result = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True,
                            timeout=10, env={**os.environ, "QT_QPA_PLATFORM": "offscreen"})
    assert result.returncode == 0, result.stderr


def test_code_exchange_keeps_session_in_memory_and_rejects_second_login(monkeypatch):
    import desktop_companion.auth as module

    class Response:
        status_code = 200
        def json(self):
            return {"session_token": "s" * 43, "csrf_token": "c" * 64, "account_name": "Demo"}

    class Client:
        def __init__(self, **_kwargs):
            import httpx
            self.cookies = httpx.Cookies()
            self.closed = False
        def post(self, url, json=None, headers=None):
            assert url == "https://talkbuddy.example/api/desktop/exchange"
            assert json == {"code": "x" * 43}
            return Response()
        def close(self): self.closed = True

    monkeypatch.setattr(module.httpx, "Client", Client)
    auth = DesktopAuth()
    assert auth.sign_in_with_code("https://talkbuddy.example", "x" * 43) == "Demo"
    assert auth.signed_in
    assert auth.control_credentials("https://talkbuddy.example") == ("s" * 43, "c" * 64)
    with pytest.raises(Exception, match="already signed in"):
        auth.sign_in_with_code("https://talkbuddy.example", "x" * 43)


@pytest.mark.parametrize("status,expected", [(401, "invalid, expired, or already used"),
                                             (429, "Too many pairing attempts"),
                                             (503, "connection failed")])
def test_pairing_errors_are_actionable_without_exposing_provider_details(monkeypatch, status, expected):
    import desktop_companion.auth as module

    class Response:
        status_code = status

    class Client:
        def __init__(self, **_kwargs):
            import httpx
            self.cookies = httpx.Cookies()
        def post(self, *_args, **_kwargs):
            return Response()
        def close(self):
            pass

    monkeypatch.setattr(module.httpx, "Client", Client)
    auth = DesktopAuth()
    with pytest.raises(LiveClientError, match=expected):
        auth.sign_in_with_code("https://talkbuddy.example", "x" * 43)
    assert not auth.signed_in
