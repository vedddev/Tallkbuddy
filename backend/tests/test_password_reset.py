"""Password reset by email, with Brevo mocked."""

import asyncio
import json
import time

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select, update

from app.auth import password_reset
from app.core import email as email_module
from app.core.config import Settings
from app.db.models import User
from tests.test_auth import VALID_USER, AuthHarness, auth_harness  # noqa: F401

FORGOT, RESET, LOGIN = "/api/auth/forgot-password", "/api/auth/reset-password", "/api/auth/login"
NEW_PASSWORD = "a-completely-new-password"
EMAIL = "test.user@example.com"


class Outbox(list[httpx.Request]):
    status = 201


@pytest.fixture
def outbox(auth_harness: AuthHarness, monkeypatch: pytest.MonkeyPatch) -> Outbox:  # noqa: F811
    settings = auth_harness.client.app.state.settings
    settings.brevo_api_key, settings.email_from = SecretStr("test-brevo-key"), " sender@example.com "
    settings.public_origin = "https://talkbuddy.example"
    sent = Outbox()

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(sent.status, json={"messageId": "1"})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(email_module.httpx, "AsyncClient",
                        lambda **options: real_client(transport=httpx.MockTransport(answer), **options))
    return sent


def ask(harness: AuthHarness, address: str = VALID_USER["email"]):
    return harness.client.post(FORGOT, json={"email": address})


def token_in(request: httpx.Request) -> str:
    text = json.loads(request.content)["textContent"]
    return text.split("https://talkbuddy.example/reset-password#")[1].split()[0]


def test_reset_changes_password_signs_out_everywhere_and_works_once(auth_harness, outbox) -> None:  # noqa: F811
    auth_harness.register()
    auth_harness.login()
    assert ask(auth_harness).status_code == 200
    message = json.loads(outbox[0].content)
    assert message["sender"]["email"] == "sender@example.com"
    assert message["to"] == [{"email": EMAIL}]
    assert outbox[0].headers["api-key"] == "test-brevo-key"
    token = token_in(outbox[0])
    assert token in message["htmlContent"]

    client = auth_harness.client
    assert client.get("/api/auth/me").status_code == 200
    assert client.post(RESET, json={"token": token, "password": NEW_PASSWORD}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert client.post(LOGIN, json={"email": EMAIL, "password": VALID_USER["password"]}).status_code == 401
    assert client.post(LOGIN, json={"email": EMAIL, "password": NEW_PASSWORD}).status_code == 200
    again = client.post(RESET, json={"token": token, "password": "yet-another-password"})
    assert again.status_code == 400
    assert "already used" in again.json()["detail"]


def test_unknown_and_inactive_accounts_get_the_same_answer_without_email(auth_harness, outbox) -> None:  # noqa: F811
    auth_harness.register()
    known = ask(auth_harness)
    unknown = ask(auth_harness, "nobody@example.com")
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    token = token_in(outbox[0])

    async def deactivate() -> None:
        async with auth_harness.sessionmaker() as db:
            await db.execute(update(User).values(is_active=False))
            await db.commit()

    asyncio.run(deactivate())
    assert ask(auth_harness).json() == known.json()
    assert len(outbox) == 1
    assert auth_harness.client.post(RESET, json={"token": token, "password": NEW_PASSWORD}).status_code == 400


def test_expired_and_altered_links_are_refused(auth_harness, outbox, monkeypatch) -> None:  # noqa: F811
    auth_harness.register()
    ask(auth_harness)
    token, client = token_in(outbox[0]), auth_harness.client
    altered = ("B" if token[0] == "A" else "A") + token[1:]
    for bad in (altered, token[:-8], "not a token!", "é" * 80, "A" * 75):
        assert client.post(RESET, json={"token": bad, "password": NEW_PASSWORD}).status_code == 400
    assert client.post(RESET, json={"token": token, "password": "too-short"}).status_code == 422
    now = time.time()
    monkeypatch.setattr(password_reset.time, "time", lambda: now + password_reset.RESET_MINUTES * 60 + 1)
    assert client.post(RESET, json={"token": token, "password": NEW_PASSWORD}).status_code == 400

    async def unchanged() -> None:
        async with auth_harness.sessionmaker() as db:
            user = await db.scalar(select(User))
            with pytest.raises(password_reset.InvalidResetLink):
                await password_reset.reset_password(
                    db, SecretStr("another-key"), password_reset.create_reset_token(SecretStr("test-brevo-key"), user),
                    NEW_PASSWORD)

    asyncio.run(unchanged())


def test_one_address_cannot_be_flooded(auth_harness, outbox) -> None:  # noqa: F811
    auth_harness.register()
    assert {ask(auth_harness).status_code for _ in range(5)} == {200}
    assert len(outbox) == 3
    assert ask(auth_harness).status_code == 429


def test_untrusted_origin_and_switched_off_feature_are_refused(auth_harness, outbox) -> None:  # noqa: F811
    client = auth_harness.client
    for path, body in ((FORGOT, {"email": EMAIL}), (RESET, {"token": "x" * 20, "password": NEW_PASSWORD})):
        assert client.post(path, json=body, headers={"Origin": "https://evil.example"}).status_code == 403
    client.app.state.settings.brevo_api_key = None
    assert ask(auth_harness).status_code == 503
    assert client.post(RESET, json={"token": "x" * 20, "password": NEW_PASSWORD}).status_code == 400


def test_failed_email_is_logged_without_private_details(auth_harness, outbox, caplog) -> None:  # noqa: F811
    auth_harness.register()
    outbox.status = 401
    assert ask(auth_harness).status_code == 200
    failures = [record.getMessage() for record in caplog.records if "email failed" in record.getMessage()]
    assert failures == ["Password reset email failed (HTTPStatusError, status 401)"]
    assert EMAIL not in caplog.text and "test-brevo-key" not in caplog.text


def test_blank_settings_mean_off_and_both_are_needed() -> None:
    off = Settings(_env_file=None, brevo_api_key=" ", email_from="")
    assert not off.password_reset_enabled
    assert Settings(_env_file=None, brevo_api_key="key", email_from="a@example.com").password_reset_enabled
    assert not Settings(_env_file=None, brevo_api_key="key").password_reset_enabled
