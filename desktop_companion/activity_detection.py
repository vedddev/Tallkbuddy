"""Conservative, local-only Windows meeting/media hints. Never opens audio."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
from dataclasses import dataclass
from enum import Enum
import os
import time
from typing import Callable, Protocol


SUPPORTED_APPS = ("teams", "zoom", "meet", "youtube", "vlc", "media_player", "spotify")
BROWSERS = {"chrome.exe", "msedge.exe", "firefox.exe", "brave.exe"}


class ActivityKind(str, Enum):
    INACTIVE = "inactive"
    APPLICATION = "application_detected"
    POSSIBLE_MEETING = "possible_meeting"
    POSSIBLE_MEDIA = "possible_media_playback"
    UNKNOWN = "unknown_activity"


@dataclass(frozen=True)
class Observation:
    processes: frozenset[str]
    foreground_process: str = ""
    foreground_title: str = ""  # transient only; never logged, saved, or shown


@dataclass(frozen=True)
class Activity:
    application: str | None
    kind: ActivityKind

    @property
    def suggestible(self) -> bool:
        return self.kind in {ActivityKind.POSSIBLE_MEETING, ActivityKind.POSSIBLE_MEDIA}


class ActivityProvider(Protocol):
    def observe(self) -> Observation: ...


def classify(observation: Observation) -> Activity:
    processes = {name.casefold() for name in observation.processes}
    process = observation.foreground_process.casefold()
    title = observation.foreground_title.casefold()[:512]
    if process in BROWSERS and ("google meet" in title or "meet.google.com" in title):
        return Activity("meet", ActivityKind.POSSIBLE_MEETING)
    if process in BROWSERS and "youtube" in title:
        return Activity("youtube", ActivityKind.POSSIBLE_MEDIA)
    for app, executable in (("teams", "ms-teams.exe"), ("teams", "teams.exe"), ("zoom", "zoom.exe")):
        if process == executable:
            if any(word in title for word in ("meeting", "call", "webinar")):
                return Activity(app, ActivityKind.POSSIBLE_MEETING)
            return Activity(app, ActivityKind.APPLICATION)
    for app, executable, generic in (("vlc", "vlc.exe", {"vlc media player", "vlc"}),
                                     ("media_player", "wmplayer.exe", {"windows media player"}),
                                     ("spotify", "spotify.exe", {"spotify"})):
        if process == executable:
            return Activity(app, ActivityKind.POSSIBLE_MEDIA if title and title not in generic
                            else ActivityKind.APPLICATION)
    for app, names in (("teams", {"ms-teams.exe", "teams.exe"}),
                       ("zoom", {"zoom.exe"}), ("vlc", {"vlc.exe"}),
                       ("media_player", {"wmplayer.exe"}), ("spotify", {"spotify.exe"})):
        if processes & names:
            return Activity(app, ActivityKind.APPLICATION)
    if process and title:
        return Activity(None, ActivityKind.UNKNOWN)
    return Activity(None, ActivityKind.INACTIVE)


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD), ("th32DefaultHeapID", ctypes.c_void_p),
        ("th32ModuleID", wintypes.DWORD), ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD), ("pcPriClassBase", wintypes.LONG),
        ("dwFlags", wintypes.DWORD), ("szExeFile", wintypes.WCHAR * 260),
    ]


class WindowsActivityProvider:
    """Win32 process snapshot + foreground title; no history or audio inspection."""

    def __init__(self, user32=None, kernel32=None) -> None:
        if os.name != "nt" and (user32 is None or kernel32 is None):
            raise OSError("Windows activity detection is unavailable on this platform.")
        self.user32 = user32 or ctypes.WinDLL("user32", use_last_error=True)
        self.kernel32 = kernel32 or ctypes.WinDLL("kernel32", use_last_error=True)
        if user32 is None:
            self.user32.GetForegroundWindow.restype = wintypes.HWND
            self.user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
            self.user32.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
        if kernel32 is None:
            self.kernel32.CreateToolhelp32Snapshot.argtypes = (wintypes.DWORD, wintypes.DWORD)
            self.kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
            self.kernel32.Process32FirstW.argtypes = (wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W))
            self.kernel32.Process32NextW.argtypes = (wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W))
            self.kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)

    def observe(self) -> Observation:
        handle = self.kernel32.CreateToolhelp32Snapshot(0x00000002, 0)
        if not handle or handle == ctypes.c_void_p(-1).value:
            raise OSError("Windows process information is unavailable.")
        entries: dict[int, str] = {}
        try:
            entry = PROCESSENTRY32W()
            entry.dwSize = ctypes.sizeof(entry)
            if not self.kernel32.Process32FirstW(handle, ctypes.byref(entry)):
                raise OSError("Windows process enumeration is unavailable.")
            while True:
                name = entry.szExeFile.casefold()
                if name in BROWSERS or name in {"teams.exe", "ms-teams.exe", "zoom.exe", "vlc.exe",
                                               "wmplayer.exe", "spotify.exe"}:
                    entries[entry.th32ProcessID] = name
                if not self.kernel32.Process32NextW(handle, ctypes.byref(entry)):
                    break
        finally:
            self.kernel32.CloseHandle(handle)
        window = self.user32.GetForegroundWindow()
        foreground_pid = wintypes.DWORD()
        title = ""
        if window:
            self.user32.GetWindowThreadProcessId(window, ctypes.byref(foreground_pid))
            if foreground_pid.value in entries:
                buffer = ctypes.create_unicode_buffer(513)
                self.user32.GetWindowTextW(window, buffer, len(buffer))
                title = buffer.value
        return Observation(frozenset(entries.values()), entries.get(foreground_pid.value, ""), title)


class SuggestionPolicy:
    """Two-poll debounce, per-activity dismissal, and bounded cooldown state."""

    def __init__(self, cooldown_seconds: int = 300, *, clock: Callable[[], float] = time.monotonic) -> None:
        self.cooldown_seconds = cooldown_seconds
        self.clock = clock
        self._candidate: Activity | None = None
        self._count = 0
        self._active: Activity | None = None
        self._dismissed: set[str] = set()
        self._last_shown: dict[str, float] = {}

    def reset(self) -> None:
        self._candidate = None
        self._count = 0
        self._active = None
        self._dismissed.clear()
        self._last_shown.clear()

    def dismiss(self, application: str) -> None:
        self._dismissed.add(application)

    def consider(self, activity: Activity, *, enabled: bool, meeting: bool, media: bool,
                 allowed_apps: frozenset[str], session_active: bool) -> Activity | None:
        if not enabled:
            self.reset()
            return None
        if activity != self._candidate:
            if self._active is not None and activity.application != self._active.application:
                self._dismissed.discard(self._active.application or "")
            self._candidate, self._count = activity, 1
            if not activity.suggestible:
                self._active = None
            return None
        self._count = min(self._count + 1, 2)
        if self._count >= 2 and not activity.suggestible:
            if activity.application is None:
                self._dismissed.clear()
            else:
                self._dismissed.discard(activity.application)
        if self._count < 2 or not activity.suggestible or activity.application is None:
            return None
        if activity.kind == ActivityKind.POSSIBLE_MEETING and not meeting:
            return None
        if activity.kind == ActivityKind.POSSIBLE_MEDIA and not media:
            return None
        if activity.application not in allowed_apps or session_active:
            return None
        if activity.application in self._dismissed or activity == self._active:
            return None
        now = self.clock()
        if now - self._last_shown.get(activity.application, float("-inf")) < self.cooldown_seconds:
            return None
        self._active = activity
        self._last_shown[activity.application] = now
        return activity
