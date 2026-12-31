"""Users' own Groq keys: secrecy, ownership, and no silent use of the shared key."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

from cryptography.fernet import Fernet
from groq import APIConnectionError, AuthenticationError, RateLimitError
import httpx
from pydantic import SecretStr
import pytest
from sqlalchemy import text

from app.ai import service as ai_service
from app.ai import user_keys
from app.ai.service import AIProviderFailure, AIProviderUnavailable, AIService, AIUserKeyError
from app.auth.security import CSRF_COOKIE_NAME, CSRF_HEADER_NAME
from app.core.config import Settings
from tests.test_auth import AuthHarness, VALID_USER, auth_harness  # noqa: F401 - isolated database fixture
from tests.test_websocket import ORIGIN, START, wav_chunk

URL = "/api/profile/groq-key"
KEY = "gsk_" + "a1B2" * 12 + "WXYZ"
OTHER = "gsk_" + "c3D4" * 12 + "9876"
MODELS = ("whisper-large-v3-turbo", "openai/gpt-oss-20b")


def groq_error(kind: type, status: int) -> Exception:
    request = httpx.Request("GET", "https://api.groq.com")
    if kind is APIConnectionError:
        return APIConnectionError(request=request)
    return kind(f"secret detail {KEY}", response=httpx.Response(status, request=request), body=None)


class FakeGroq:
    """Stands in for Groq and records which key each client was given."""

    used: list[str] = []
    models_result: object = MODELS
    chat_error: Exception | None = None

    def __init__(self, *, api_key: str, **_options: object) -> None:
        self.api_key = api_key
        self.models = SimpleNamespace(list=self._models)
        self.audio = SimpleNamespace(transcriptions=SimpleNamespace(create=self._transcribe))
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._chat))

    async def __aenter__(self) -> "FakeGroq":
        return self

    async def __aexit__(self, *_args: object) -> None:
        return None

    async def close(self) -> None:
        return None

    async def _models(self) -> object:
        if isinstance(self.models_result, Exception):
            raise self.models_result
        return SimpleNamespace(data=[SimpleNamespace(id=name) for name in self.models_result])

    async def _transcribe(self, **_options: object) -> object:
        return SimpleNamespace(text="Hello", language="en", duration=1)

    async def _chat(self, **_options: object) -> object:
        FakeGroq.used.append(self.api_key)
        if self.chat_error:
            raise self.chat_error
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="Bonjour"), finish_reason="stop")], usage=None)


@pytest.fixture
def groq(monkeypatch: pytest.MonkeyPatch) -> type[FakeGroq]:
    monkeypatch.setattr(FakeGroq, "used", [])
    monkeypatch.setattr(user_keys, "AsyncGroq", FakeGroq)
    monkeypatch.setattr(ai_service, "AsyncGroq", FakeGroq)
    return FakeGroq


@pytest.fixture
def logged_in(auth_harness: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch) -> AuthHarness:  # noqa: F811
    settings = auth_harness.client.app.state.settings
    monkeypatch.setattr(settings, "user_key_encryption_key", SecretStr(Fernet.generate_key().decode()))
    monkeypatch.setattr(settings, "groq_api_key", SecretStr("shared-key"))
    auth_harness.register()
    auth_harness.login()
    return auth_harness


def headers(harness: AuthHarness) -> dict[str, str]:
    return {CSRF_HEADER_NAME: harness.client.cookies[CSRF_COOKIE_NAME]}


def save(harness: AuthHarness, key: str = KEY):
    return harness.client.put(URL, json={"api_key": key}, headers=headers(harness))


def translate(harness: AuthHarness):
    return harness.client.post("/api/ai/translate", json={"text": "Hello", "target_language": "fr"}, headers=headers(harness))


def stored(harness: AuthHarness) -> list[tuple]:
    async def read() -> list[tuple]:
        async with harness.sessionmaker() as db:
            return [tuple(row) for row in await db.execute(text("SELECT encrypted_key, last4 FROM provider_keys"))]
    return asyncio.run(read())


def test_own_key_is_used_replaced_and_removed(logged_in: AuthHarness, groq: type[FakeGroq], caplog: pytest.LogCaptureFixture) -> None:
    assert logged_in.client.get(URL).json() == {"available": True, "last4": None, "free_use_percent": None}
    assert translate(logged_in).status_code == 200
    response = save(logged_in, f"  {KEY}\n")
    assert response.status_code == 200 and response.json() == {"available": True, "last4": "WXYZ", "free_use_percent": None}
    assert translate(logged_in).status_code == 200
    assert save(logged_in, OTHER).json()["last4"] == "9876"
    assert translate(logged_in).status_code == 200
    status = logged_in.client.get(URL)
    assert status.headers["cache-control"] == "no-store"
    rows = stored(logged_in)
    assert len(rows) == 1
    for secret in (KEY, OTHER):
        assert secret not in status.text + rows[0][0] + caplog.text
    assert logged_in.client.delete(URL, headers=headers(logged_in)).status_code == 204
    assert logged_in.client.get(URL).json()["last4"] is None
    assert translate(logged_in).status_code == 200
    assert groq.used == ["shared-key", KEY, OTHER, "shared-key"]


def test_another_account_neither_sees_nor_uses_the_key(logged_in: AuthHarness, groq: type[FakeGroq]) -> None:
    save(logged_in)
    other = {**VALID_USER, "email": "someone-else@example.com"}
    assert logged_in.client.post("/api/auth/register", json=other).status_code == 201
    logged_in.client.post("/api/auth/login", json={"email": other["email"], "password": other["password"]})
    assert logged_in.client.get(URL).json()["last4"] is None
    assert translate(logged_in).status_code == 200
    assert groq.used == ["shared-key"]


@pytest.mark.parametrize(("error", "status", "message"), [
    (groq_error(AuthenticationError, 401), 400, "didn't accept your key"),
    (groq_error(RateLimitError, 429), 400, "reached its limit"),
])
def test_failing_own_key_is_explained_without_using_the_shared_key(
    logged_in: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture, error: Exception, status: int, message: str,
) -> None:
    save(logged_in)
    monkeypatch.setattr(groq, "chat_error", error)
    response = translate(logged_in)
    assert response.status_code == status and message in response.json()["detail"]
    assert groq.used == [KEY]
    assert KEY not in response.text + caplog.text


@pytest.mark.parametrize(("key", "models", "status"), [
    ("sk-not-groq", MODELS, 422),
    (KEY, groq_error(AuthenticationError, 401), 422),
    (KEY, MODELS[:1], 422),
    (KEY, groq_error(APIConnectionError, 0), 503),
])
def test_unusable_key_is_not_saved_or_echoed(
    logged_in: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch, key: str, models: object, status: int,
) -> None:
    monkeypatch.setattr(groq, "models_result", models)
    response = save(logged_in, key)
    assert response.status_code == status and key not in response.text
    assert stored(logged_in) == []


def test_changed_master_key_is_explained(logged_in: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch) -> None:
    save(logged_in)
    monkeypatch.setattr(logged_in.client.app.state.settings, "user_key_encryption_key", SecretStr(Fernet.generate_key().decode()))
    response = translate(logged_in)
    assert response.status_code == 400 and "Add it again" in response.json()["detail"]
    assert groq.used == []


def test_copied_ciphertext_does_not_work_for_another_user() -> None:
    master, owner = SecretStr(Fernet.generate_key().decode()), uuid4()
    sealed = user_keys.encrypt_key(master, owner, KEY)
    assert user_keys.decrypt_key(master, owner, sealed) == KEY
    with pytest.raises(user_keys.UserKeyUnreadable):
        user_keys.decrypt_key(master, uuid4(), sealed)


def test_feature_is_off_without_a_master_key(logged_in: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(logged_in.client.app.state.settings, "user_key_encryption_key", None)
    assert logged_in.client.get(URL).json() == {"available": False, "last4": None, "free_use_percent": None}
    assert save(logged_in).status_code == 404
    assert translate(logged_in).status_code == 200
    assert groq.used == ["shared-key"]


def test_requires_sign_in_csrf_and_trusted_origin(logged_in: AuthHarness) -> None:
    client = logged_in.client
    assert client.put(URL, json={"api_key": KEY}).status_code == 403
    assert client.delete(URL).status_code == 403
    assert client.put(URL, json={"api_key": KEY}, headers={**headers(logged_in), "Origin": "https://attacker.example"}).status_code == 403
    client.cookies.clear()
    assert client.get(URL).status_code == 401
    assert client.put(URL, json={"api_key": KEY}).status_code == 401


def test_shared_key_errors_stay_generic() -> None:
    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=AsyncMock(side_effect=groq_error(RateLimitError, 429)))))
    with pytest.raises(AIProviderUnavailable):
        asyncio.run(AIService(client, Settings(_env_file=None)).translate("Hello", "fr"))
    client.chat.completions.create.side_effect = groq_error(AuthenticationError, 401)
    with pytest.raises(AIProviderFailure) as caught:
        asyncio.run(AIService(client, Settings(_env_file=None)).translate("Hello", "fr"))
    assert not isinstance(caught.value, AIUserKeyError)


def test_live_translation_uses_the_own_key(logged_in: AuthHarness, groq: type[FakeGroq]) -> None:
    save(logged_in)
    with logged_in.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json(START)
        assert socket.receive_json()["type"] == "ready"
        socket.send_bytes(wav_chunk())
        while (message := socket.receive_json())["type"] == "processing":
            pass
        assert message["type"] == "result"
    assert groq.used == [KEY]


@pytest.mark.parametrize(("error", "recoverable"), [
    (groq_error(AuthenticationError, 401), False), (groq_error(RateLimitError, 429), True),
])
def test_live_translation_explains_a_failing_own_key(
    logged_in: AuthHarness, groq: type[FakeGroq], monkeypatch: pytest.MonkeyPatch, error: Exception, recoverable: bool,
) -> None:
    save(logged_in)
    monkeypatch.setattr(groq, "chat_error", error)
    with logged_in.client.websocket_connect("/ws/translate", headers=ORIGIN) as socket:
        socket.send_json(START)
        assert socket.receive_json()["type"] == "ready"
        socket.send_bytes(wav_chunk())
        while (message := socket.receive_json())["type"] == "processing":
            pass
        assert (message["type"], message["code"], message["recoverable"]) == ("error", "user_key_failed", recoverable)
        assert KEY not in str(message)
        if recoverable:
            socket.send_json({"type": "ping"})
            assert socket.receive_json()["type"] == "pong"
        else:
            assert socket.receive()["type"] == "websocket.close"
    assert groq.used == [KEY]


def test_blank_master_key_means_off() -> None:
    assert Settings(_env_file=None, user_key_encryption_key="").user_key_encryption_key is None
