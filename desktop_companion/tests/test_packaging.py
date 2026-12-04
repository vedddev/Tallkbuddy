"""No provider calls or device access in packaging checks."""

import json
from pathlib import Path
import struct
import sys
from threading import Event, Thread

import httpx
import pytest

from desktop_bridge.config import language_registry_path, load_language_registry
from desktop_bridge.live_client import LiveClientError
from desktop_companion.auth import DesktopAuth
from desktop_companion.build_assets import create_icon
from desktop_companion import build_notices
from desktop_companion.packaging import self_test


def test_frozen_language_registry_uses_bundle_resource(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    shared = tmp_path / "shared"
    shared.mkdir()
    shared.joinpath("languages.json").write_text(json.dumps([{
        "code": "hi", "name": "Hindi", "native": "हिन्दी", "whisper_code": "hi",
        "speech_tag": "hi-IN", "api_enabled": True,
    }]), encoding="utf-8")
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    assert language_registry_path() == shared / "languages.json"
    assert load_language_registry()[0].code == "hi"
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    with pytest.raises(RuntimeError, match="license notices"):
        self_test(require_frozen=True)


def test_windows_icon_is_valid_multisize_ico(tmp_path: Path) -> None:
    pytest.importorskip("PySide6")
    icon = tmp_path / "talkbuddy.ico"
    create_icon(icon)
    data = icon.read_bytes()
    assert struct.unpack_from("<HHH", data) == (0, 1, 5)
    assert data[-8:] != b"\x00" * 8


def test_license_manifest_records_exact_installed_wheel(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(build_notices, "RUNTIME_PACKAGES", ("sounddevice",))
    notice = tmp_path / "notices.txt"
    build_notices.create_notices(notice)
    content = notice.read_text(encoding="utf-8")
    assert "sounddevice 0.5.6" in content
    assert "License metadata: MIT" in content


def test_signout_during_network_login_cannot_restore_session() -> None:
    entered, release = Event(), Event()
    client = httpx.Client()
    client.cookies.set("talkbuddy_session", "test-only-session")
    revoked: list[str] = []

    def slow_login(*_args: str) -> httpx.Client:
        entered.set()
        assert release.wait(2)
        return client

    auth = DesktopAuth(login_fn=slow_login, logout_fn=lambda _server, _client: revoked.append("revoked"))
    errors: list[Exception] = []

    def attempt() -> None:
        try:
            auth.sign_in("http://127.0.0.1:8000", "test@example.com", "password")
        except Exception as exc:
            errors.append(exc)

    worker = Thread(target=attempt)
    worker.start()
    assert entered.wait(2)
    assert not auth.signed_in  # must not wait for the HTTP timeout
    auth.sign_out()
    release.set()
    worker.join(timeout=2)
    assert not worker.is_alive()
    assert len(errors) == 1 and isinstance(errors[0], LiveClientError)
    assert not auth.signed_in and client.is_closed and revoked == ["revoked"]
