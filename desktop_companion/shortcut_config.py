"""Validated, non-sensitive desktop shortcut preferences without a Qt dependency."""

from dataclasses import dataclass


ACTION_NAMES = ("toggle_session", "pause_resume", "toggle_captions", "open_window", "emergency_stop", "toggle_widget")
DEFAULT_SHORTCUTS = (
    "Ctrl+Shift+Space", "Ctrl+Shift+P", "Ctrl+Shift+T", "Ctrl+Shift+B", "Ctrl+Shift+X", "Ctrl+Shift+E",
)
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004


class HotkeyError(ValueError):
    pass


@dataclass(frozen=True)
class HotkeySpec:
    modifiers: int
    virtual_key: int
    label: str


def parse_shortcut(value: str) -> HotkeySpec:
    parts = [part.strip().casefold() for part in value.split("+")]
    if len(parts) < 2 or any(not part for part in parts) or len(parts) != len(set(parts)):
        raise HotkeyError("Use a shortcut such as Ctrl+Shift+Space.")
    key = parts[-1]
    modifiers = set(parts[:-1])
    if not modifiers <= {"ctrl", "control", "shift", "alt"} or not ({"ctrl", "control"} & modifiers):
        raise HotkeyError("Shortcuts must include Ctrl and may include Shift or Alt.")
    if "ctrl" in modifiers and "control" in modifiers:
        raise HotkeyError("Ctrl is listed twice.")
    mask = MOD_CONTROL | (MOD_SHIFT if "shift" in modifiers else 0) | (MOD_ALT if "alt" in modifiers else 0)
    if key == "space":
        virtual_key = 0x20
        label = "Space"
    elif len(key) == 1 and key.isascii() and key.isalnum():
        virtual_key = ord(key.upper())
        label = key.upper()
    else:
        raise HotkeyError("Use one letter, digit, or Space as the shortcut key.")
    labels = ["Ctrl"]
    if mask & MOD_SHIFT:
        labels.append("Shift")
    if mask & MOD_ALT:
        labels.append("Alt")
    return HotkeySpec(mask, virtual_key, "+".join([*labels, label]))


def validate_shortcuts(values: tuple[str, ...]) -> tuple[HotkeySpec, ...]:
    if len(values) != len(ACTION_NAMES):
        raise HotkeyError(f"Configure exactly {len(ACTION_NAMES)} desktop shortcuts.")
    parsed = tuple(parse_shortcut(item) for item in values)
    if len({(item.modifiers, item.virtual_key) for item in parsed}) != len(parsed):
        raise HotkeyError("Two actions cannot use the same global shortcut.")
    return parsed
