"""Windows RegisterHotKey integration; receives only configured WM_HOTKEY events."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
import sys
import time
from typing import Callable, Mapping, Protocol

from PySide6.QtCore import QAbstractNativeEventFilter


from desktop_companion.shortcut_config import (
    ACTION_NAMES, DEFAULT_SHORTCUTS, HotkeyError, validate_shortcuts,
)

WM_HOTKEY = 0x0312
MOD_NOREPEAT = 0x4000
FIRST_ID = 0xB100


class HotkeyBackend(Protocol):
    def register(self, identifier: int, modifiers: int, virtual_key: int) -> bool: ...
    def unregister(self, identifier: int) -> None: ...


class WindowsHotkeyBackend:
    def __init__(self) -> None:
        if sys.platform != "win32":
            raise HotkeyError("Global shortcuts are supported on Windows only.")
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.user32.RegisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT)
        self.user32.RegisterHotKey.restype = wintypes.BOOL
        self.user32.UnregisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.UnregisterHotKey.restype = wintypes.BOOL

    def register(self, identifier: int, modifiers: int, virtual_key: int) -> bool:
        return bool(self.user32.RegisterHotKey(None, identifier, modifiers | MOD_NOREPEAT, virtual_key))

    def unregister(self, identifier: int) -> None:
        self.user32.UnregisterHotKey(None, identifier)


class HotkeyManager(QAbstractNativeEventFilter):
    def __init__(self, callbacks: Mapping[str, Callable[[], None]], backend: HotkeyBackend | None = None,
                 clock: Callable[[], float] = time.monotonic) -> None:
        super().__init__()
        self.callbacks = callbacks
        self.backend = backend or WindowsHotkeyBackend()
        self.registered: dict[int, str] = {}
        self.current: tuple[str, ...] = DEFAULT_SHORTCUTS
        self._clock = clock
        self._last_dispatch: dict[str, float] = {}

    def apply(self, enabled: bool, shortcuts: tuple[str, ...]) -> None:
        specs = validate_shortcuts(shortcuts)
        previous = (self.current, bool(self.registered))
        self.unregister_all()
        if not enabled:
            self.current = shortcuts
            return
        try:
            for position, spec in enumerate(specs):
                identifier = FIRST_ID + position
                if not self.backend.register(identifier, spec.modifiers, spec.virtual_key):
                    raise HotkeyError(f"Could not register {spec.label}; another application may be using it.")
                self.registered[identifier] = ACTION_NAMES[position]
        except HotkeyError:
            self.unregister_all()
            if previous[1]:
                for position, spec in enumerate(validate_shortcuts(previous[0])):
                    identifier = FIRST_ID + position
                    if self.backend.register(identifier, spec.modifiers, spec.virtual_key):
                        self.registered[identifier] = ACTION_NAMES[position]
            self.current = previous[0]
            raise
        self.current = shortcuts

    def unregister_all(self) -> None:
        for identifier in tuple(self.registered):
            self.backend.unregister(identifier)
        self.registered.clear()

    def dispatch(self, identifier: int) -> bool:
        action = self.registered.get(identifier)
        if action is None:
            return False
        now = self._clock()
        if action != "emergency_stop" and now - self._last_dispatch.get(action, float("-inf")) < 0.35:
            return True
        self._last_dispatch[action] = now
        callback = self.callbacks.get(action)
        if callback is not None:
            callback()
        return True

    def nativeEventFilter(self, eventType, message):  # type: ignore[override]
        if bytes(eventType) != b"windows_dispatcher_MSG":
            return False
        event = ctypes.cast(int(message), ctypes.POINTER(wintypes.MSG)).contents
        return self.dispatch(int(event.wParam)) if event.message == WM_HOTKEY else False
