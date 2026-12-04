"""Deterministic, no-audio checks for local activity hints."""

import ctypes
from dataclasses import replace

import pytest

from desktop_companion.activity_detection import (
    PROCESSENTRY32W, Activity, ActivityKind, Observation, SuggestionPolicy, WindowsActivityProvider, classify,
)
from desktop_companion.settings import CompanionSettings


def observation(process, title, processes=()):
    return Observation(frozenset(processes), process, title)


@pytest.mark.parametrize(("process", "title", "application", "kind"), [
    ("ms-teams.exe", "Microsoft Teams", "teams", ActivityKind.APPLICATION),
    ("ms-teams.exe", "Meeting - private title", "teams", ActivityKind.POSSIBLE_MEETING),
    ("zoom.exe", "Zoom", "zoom", ActivityKind.APPLICATION),
    ("zoom.exe", "Meeting", "zoom", ActivityKind.POSSIBLE_MEETING),
    ("chrome.exe", "Google Meet - private title", "meet", ActivityKind.POSSIBLE_MEETING),
    ("msedge.exe", "YouTube - private video", "youtube", ActivityKind.POSSIBLE_MEDIA),
    ("vlc.exe", "VLC media player", "vlc", ActivityKind.APPLICATION),
    ("vlc.exe", "movie.mp4 - VLC media player", "vlc", ActivityKind.POSSIBLE_MEDIA),
    ("wmplayer.exe", "song - Windows Media Player", "media_player", ActivityKind.POSSIBLE_MEDIA),
    ("spotify.exe", "Spotify", "spotify", ActivityKind.APPLICATION),
])
def test_conservative_classification(process, title, application, kind):
    result = classify(observation(process, title))
    assert result == Activity(application, kind)
    assert title not in repr(result)


def test_background_process_is_only_application_hint():
    assert classify(observation("", "", ["zoom.exe"])) == Activity("zoom", ActivityKind.APPLICATION)
    assert classify(observation("chrome.exe", "Google Meet", ["chrome.exe"])).suggestible
    assert classify(observation("chrome.exe", "private email", ["chrome.exe"])).kind == ActivityKind.UNKNOWN
    assert classify(observation("", "")).kind == ActivityKind.INACTIVE


def test_debounce_dismissal_cooldown_and_new_activity_period():
    now = [1000.0]
    policy = SuggestionPolicy(60, clock=lambda: now[0])
    meeting = Activity("meet", ActivityKind.POSSIBLE_MEETING)
    kwargs = dict(enabled=True, meeting=True, media=True, allowed_apps=frozenset({"meet"}), session_active=False)
    assert policy.consider(meeting, **kwargs) is None
    assert policy.consider(meeting, **kwargs) == meeting
    assert policy.consider(meeting, **kwargs) is None
    policy.dismiss("meet")
    inactive = Activity(None, ActivityKind.INACTIVE)
    policy.consider(inactive, **kwargs)
    policy.consider(inactive, **kwargs)
    policy.consider(meeting, **kwargs)
    assert policy.consider(meeting, **kwargs) is None  # cooldown survives activity end
    now[0] += 61
    policy.consider(inactive, **kwargs)
    policy.consider(inactive, **kwargs)
    policy.consider(meeting, **kwargs)
    assert policy.consider(meeting, **kwargs) == meeting


def test_suppression_and_disable_clear_policy():
    policy = SuggestionPolicy(30)
    media = Activity("youtube", ActivityKind.POSSIBLE_MEDIA)
    kwargs = dict(enabled=True, meeting=True, media=True, allowed_apps=frozenset({"youtube"}), session_active=True)
    policy.consider(media, **kwargs)
    assert policy.consider(media, **kwargs) is None
    assert policy.consider(media, **{**kwargs, "media": False, "session_active": False}) is None
    assert policy.consider(media, **{**kwargs, "allowed_apps": frozenset(), "session_active": False}) is None
    assert policy.consider(media, **{**kwargs, "enabled": False}) is None
    assert policy.consider(media, **{**kwargs, "session_active": False}) is None
    assert policy.consider(media, **{**kwargs, "session_active": False}) == media


class Store:
    def __init__(self):
        self.items = {}
    def value(self, key, default=None):
        return self.items.get(key, default)
    def setValue(self, key, value):
        self.items[key] = value


def test_detection_preferences_are_opt_in_and_non_sensitive():
    store = Store()
    assert not CompanionSettings.from_store(store).detection_enabled
    value = replace(CompanionSettings(), detection_enabled=True, detection_apps=("meet", "youtube"),
                    detection_cooldown_seconds=90, audio_source="system", target="mr")
    value.save(store)
    loaded = CompanionSettings.from_store(store)
    assert loaded.detection_enabled and loaded.detection_apps == ("meet", "youtube")
    assert loaded.audio_source == "system" and loaded.target == "mr"
    assert not any(word in key for key in store.items for word in ("title", "transcript", "cookie", "audio_content"))
    with pytest.raises(ValueError, match="cooldown"):
        replace(value, detection_cooldown_seconds=1).validated()
    with pytest.raises(ValueError, match="applications"):
        replace(value, detection_apps=("unknown",)).validated()


def test_windows_provider_reports_unavailable_on_other_platform(monkeypatch):
    import desktop_companion.activity_detection as module
    if module.os.name != "nt":
        with pytest.raises(OSError, match="Windows"):
            WindowsActivityProvider()


def test_win32_provider_filters_titles_and_closes_process_snapshot():
    class Kernel:
        closed = False
        def CreateToolhelp32Snapshot(self, *_args):
            return 123
        def Process32FirstW(self, _handle, pointer):
            item = ctypes.cast(pointer, ctypes.POINTER(PROCESSENTRY32W)).contents
            item.th32ProcessID = 42
            item.szExeFile = "chrome.exe"
            return 1
        def Process32NextW(self, *_args):
            return 0
        def CloseHandle(self, handle):
            self.closed = handle == 123
    class User:
        title_reads = 0
        pid = 42
        def GetForegroundWindow(self):
            return 88
        def GetWindowThreadProcessId(self, _window, pointer):
            ctypes.cast(pointer, ctypes.POINTER(ctypes.c_ulong)).contents.value = self.pid
        def GetWindowTextW(self, _window, buffer, _length):
            self.title_reads += 1
            buffer.value = "Google Meet - confidential title"
    kernel, user = Kernel(), User()
    provider = WindowsActivityProvider(user32=user, kernel32=kernel)
    item = provider.observe()
    assert item.foreground_process == "chrome.exe"
    assert classify(item) == Activity("meet", ActivityKind.POSSIBLE_MEETING)
    assert kernel.closed and user.title_reads == 1
    user.pid = 100  # unrelated foreground process: do not read its private title
    assert provider.observe().foreground_title == ""
    assert user.title_reads == 1


def test_windows_api_failure_is_controlled():
    class Kernel:
        def CreateToolhelp32Snapshot(self, *_args):
            return 0
    class User:
        pass
    with pytest.raises(OSError, match="unavailable"):
        WindowsActivityProvider(user32=User(), kernel32=Kernel()).observe()
    class EmptyKernel(Kernel):
        closed = False
        def CreateToolhelp32Snapshot(self, *_args):
            return 123
        def Process32FirstW(self, *_args):
            return 0
        def CloseHandle(self, _handle):
            self.closed = True
    empty = EmptyKernel()
    with pytest.raises(OSError, match="enumeration"):
        WindowsActivityProvider(user32=User(), kernel32=empty).observe()
    assert empty.closed
