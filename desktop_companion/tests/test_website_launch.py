"""Protocol handoff carries no credentials; desktop exchanges a one-time code."""

import pytest

from desktop_companion.launch import parse_connect_uri, protocol_command
from desktop_companion.auth import DesktopAuth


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
