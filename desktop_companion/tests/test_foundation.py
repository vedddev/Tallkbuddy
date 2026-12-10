"""Hardware-free tests for the optional native companion foundation."""

from dataclasses import replace
from threading import Event

import httpx
import pytest

from desktop_bridge.audio_devices import AudioDevice, DeviceError
from desktop_bridge.live_client import LiveClientError, TranslationConnection
from desktop_companion.audio_sources import MicrophoneSource
from desktop_companion.auth import DesktopAuth
from desktop_companion.backend import BackendConnectionFactory
from desktop_companion.devices import device_label, discover_devices
from desktop_companion.session import SessionController, SessionState, SessionTransitionError
from desktop_companion.settings import CompanionSettings
import desktop_companion.settings as companion_settings_module
from desktop_companion.tray_model import tray_actions


class Store:
    def __init__(self) -> None:
        self.items: dict[str, object] = {}

    def value(self, key: str, default: object = None) -> object:
        return self.items.get(key, default)

    def setValue(self, key: str, value: object) -> None:
        self.items[key] = value


def test_settings_default_privacy_and_non_sensitive_persistence() -> None:
    store = Store()
    initial = CompanionSettings.from_store(store)
    assert initial.theme == "dark" and initial.save_history is False
    value = replace(initial, source="auto", target="mr", microphone_index=23, output_index=18, theme="light")
    value.save(store)
    assert CompanionSettings.from_store(store).target == "mr"
    assert CompanionSettings.from_store(store).microphone_index is None
    assert "password" not in store.items and "talkbuddy_session" not in store.items
    assert "microphone_index" not in store.items and "output_index" not in store.items
    with pytest.raises(ValueError, match="history"):
        replace(value, save_history=True).validated()


def test_portable_build_has_no_development_backend_default(monkeypatch) -> None:
    monkeypatch.setattr(companion_settings_module.sys, "frozen", True, raising=False)
    store = Store()
    assert CompanionSettings.from_store(store).server == ""
    with pytest.raises(LiveClientError):
        CompanionSettings.from_store(store).validated()
    store.setValue("server", "https://staging.example")
    assert CompanionSettings.from_store(store).server == "https://staging.example"


@pytest.mark.parametrize("server", ["http://remote.example", "https://user:pass@remote.example", "https://remote.example/path"])
def test_remote_or_embedded_secret_url_is_rejected(server: str) -> None:
    with pytest.raises(LiveClientError):
        replace(CompanionSettings(), server=server).validated()


def test_session_requires_auth_and_real_capture_before_listening() -> None:
    session = SessionController()
    assert session.state == SessionState.IDLE
    with pytest.raises(SessionTransitionError, match="Sign in"):
        session.start(authenticated=False, microphone_selected=True)
    with pytest.raises(SessionTransitionError, match="microphone"):
        session.start(authenticated=True, microphone_selected=False)
    session.start(authenticated=True, microphone_selected=True)
    assert session.state == SessionState.CONNECTING and not session.capture_active
    with pytest.raises(SessionTransitionError, match="already active"):
        session.start(authenticated=True, microphone_selected=True)
    session.capture_started()
    assert session.state == SessionState.LISTENING and session.capture_active
    session.processing_started()
    assert session.state == SessionState.PROCESSING
    session.processing_finished()
    session.pause()
    assert session.state == SessionState.PAUSED
    session.resume()
    session.stop()
    assert session.state == SessionState.STOPPING and not session.capture_active
    session.stopped()
    assert session.state == SessionState.IDLE


def test_disconnect_error_and_duplicate_prevention() -> None:
    session = SessionController()
    session.start(authenticated=True, microphone_selected=True)
    session.disconnected()
    assert session.state == SessionState.DISCONNECTED and not session.capture_active
    session.start(authenticated=True, microphone_selected=True)
    session.failed()
    assert session.state == SessionState.ERROR
    session.stopped()
    assert tray_actions(SessionState.IDLE).start is False
    assert tray_actions(SessionState.LISTENING).stop is False
    assert tray_actions(SessionState.LISTENING, live_supported=True).stop is True
    assert tray_actions(SessionState.IDLE).quit is True


def test_device_enumeration_is_read_only_and_requires_explicit_selection() -> None:
    physical = AudioDevice(23, "Realtek microphone with a very long friendly name", 2, 0, 48000, "WASAPI")
    cable = AudioDevice(22, "CABLE Output", 2, 0, 48000, "WASAPI")
    speaker = AudioDevice(18, "CABLE Input", 0, 2, 48000, "WASAPI")
    snapshot = discover_devices(lambda: [physical, cable, speaker], lambda: [23, 18])
    assert [item.index for item in snapshot.inputs] == [23, 22]
    assert snapshot.default_input_index == 23 and snapshot.default_output_index == 18
    assert snapshot.microphone(23) == physical
    assert snapshot.output(18) == speaker
    assert "Default" in device_label(physical, default=True)
    assert "#23" in device_label(physical)
    with pytest.raises(DeviceError, match="virtual"):
        snapshot.microphone(22)
    with pytest.raises(DeviceError, match="unavailable"):
        snapshot.microphone(18)
    with pytest.raises(DeviceError, match="unavailable"):
        snapshot.output(23)


def test_capture_source_reuses_bridge_and_honors_stop_pause_events() -> None:
    mic = AudioDevice(1, "Physical microphone", 1, 0, 44100)
    observed: dict[str, object] = {}
    def capture(device, callback, *, stop_event, pause_event, on_ready, on_level, report):
        observed.update(device=device, callback=callback, stop=stop_event, pause=pause_event)
        return "finished"
    source = MicrophoneSource(mic, capture_fn=capture, enumerator=lambda: [mic])
    stop, pause = Event(), Event()
    callback = lambda phrase: None
    assert source.run(callback, stop_event=stop, pause_event=pause) == "finished"
    assert observed == {"device": mic, "callback": callback, "stop": stop, "pause": pause}
    with pytest.raises(DeviceError):
        MicrophoneSource(AudioDevice(2, "CABLE Output", 1, 0, 48000))


def test_microphone_source_rejects_reassigned_index_before_capture() -> None:
    selected = AudioDevice(4, "Physical microphone", 1, 0, 48000, "WASAPI")
    switched = AudioDevice(4, "Other microphone", 1, 0, 48000, "WASAPI")
    source = MicrophoneSource(selected, capture_fn=lambda *_args, **_kwargs: pytest.fail("capture started"),
                              enumerator=lambda: [switched])
    with pytest.raises(DeviceError, match="changed"):
        source.run(lambda _: None, stop_event=Event(), pause_event=Event())


def test_auth_uses_in_memory_cookies_and_cleans_up_on_logout() -> None:
    client = httpx.Client()
    client.cookies.set("talkbuddy_session", "test-only-session")
    client.cookies.set("talkbuddy_csrf", "test-only-csrf")
    calls: list[object] = []
    auth = DesktopAuth(login_fn=lambda server, email, password: calls.append((server, email, password)) or client,
                       logout_fn=lambda server, active: calls.append(("logout", server, active)))
    auth.sign_in("http://127.0.0.1:8000", "test@example.com", "test-only-password")
    assert auth.signed_in
    assert calls[0][0] == "http://127.0.0.1:8000"
    with pytest.raises(LiveClientError, match="Sign out"):
        auth.sign_in("http://127.0.0.1:8000", "another@example.com", "password")
    factory = BackendConnectionFactory(auth)
    connection = factory.translation(CompanionSettings())
    assert isinstance(connection, TranslationConnection)
    assert connection.origin == "http://127.0.0.1:8000" and connection.target == "hi"
    assert connection.save_history is False
    auth.sign_out()
    assert not auth.signed_in and not client.cookies
    assert calls[1][0] == "logout"
    with pytest.raises(LiveClientError, match="Sign in"):
        factory.translation(CompanionSettings())


def test_auth_rejects_missing_cookie_and_never_persists_credentials() -> None:
    client = httpx.Client()
    auth = DesktopAuth(login_fn=lambda *_: client)
    with pytest.raises(LiveClientError, match="session"):
        auth.sign_in("http://localhost:8000", "person@example.com", "test-only-password")
    assert not auth.signed_in and client.is_closed
    with pytest.raises(LiveClientError, match="HTTPS"):
        auth.sign_in("http://remote.example", "person@example.com", "test-only-password")
