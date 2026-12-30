"""Profile picture ownership, validation, and write protection."""

from base64 import b64encode

import pytest

from app.auth.security import CSRF_COOKIE_NAME, CSRF_HEADER_NAME
from app.db.models import MAX_PICTURE_BYTES
from tests.test_auth import AuthHarness, VALID_USER, auth_harness  # noqa: F401 - isolated database fixture

URL = "/api/profile/picture"


def jpeg(body: bytes = b"one") -> str:
    return "data:image/jpeg;base64," + b64encode(b"\xff\xd8\xff" + body + b"\xff\xd9").decode()


def headers(harness: AuthHarness) -> dict[str, str]:
    return {CSRF_HEADER_NAME: harness.client.cookies[CSRF_COOKIE_NAME]}


@pytest.fixture
def logged_in(auth_harness: AuthHarness) -> AuthHarness:  # noqa: F811
    auth_harness.register()
    auth_harness.login()
    return auth_harness


def test_save_replace_and_remove(logged_in: AuthHarness) -> None:
    client = logged_in.client
    assert client.get(URL).json() == {"image": None}
    for image in (jpeg(), jpeg(b"two")):
        assert client.put(URL, json={"image": image}, headers=headers(logged_in)).status_code == 204
        response = client.get(URL)
        assert response.json() == {"image": image}
        assert response.headers["cache-control"] == "no-store"
    assert client.delete(URL, headers=headers(logged_in)).status_code == 204
    assert client.get(URL).json() == {"image": None}


def test_another_account_cannot_see_the_picture(logged_in: AuthHarness) -> None:
    client = logged_in.client
    client.put(URL, json={"image": jpeg()}, headers=headers(logged_in))
    other = {**VALID_USER, "email": "someone-else@example.com"}
    assert client.post("/api/auth/register", json=other).status_code == 201
    login = client.post("/api/auth/login", json={"email": other["email"], "password": other["password"]})
    assert login.status_code == 200
    assert client.get(URL).json() == {"image": None}


@pytest.mark.parametrize("image", [
    "",
    "data:image/svg+xml;base64,PHN2Zy8+",
    "data:image/jpeg;base64,not base64!",
    "data:image/jpeg;base64," + b64encode(b"<script>").decode(),
    jpeg(b"x" * MAX_PICTURE_BYTES),
])
def test_rejects_anything_but_a_small_jpeg(logged_in: AuthHarness, image: str) -> None:
    response = logged_in.client.put(URL, json={"image": image}, headers=headers(logged_in))
    assert response.status_code == 422
    assert logged_in.client.get(URL).json() == {"image": None}


def test_requires_sign_in_csrf_and_trusted_origin(auth_harness: AuthHarness) -> None:  # noqa: F811
    client = auth_harness.client
    assert client.get(URL).status_code == 401
    assert client.put(URL, json={"image": jpeg()}).status_code == 401
    auth_harness.register()
    auth_harness.login()
    assert client.put(URL, json={"image": jpeg()}).status_code == 403
    assert client.delete(URL).status_code == 403
    untrusted = {**headers(auth_harness), "Origin": "https://attacker.example"}
    assert client.put(URL, json={"image": jpeg()}, headers=untrusted).status_code == 403
