"""Opt-in Windows URL protocol registration and strict launch URI validation."""

import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from desktop_bridge.live_client import server_origin


SCHEME = "talkbuddy"
CODE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{32,128}$")


def parse_connect_uri(value: str) -> tuple[str, str]:
    if len(value) > 1024:
        raise ValueError("Desktop launch request is too long.")
    parsed = urlsplit(value)
    if parsed.scheme != SCHEME or parsed.netloc != "connect" or parsed.path not in ("", "/") or parsed.fragment:
        raise ValueError("Invalid TalkBuddy Desktop launch request.")
    fields = parse_qs(parsed.query, keep_blank_values=True, strict_parsing=True)
    if set(fields) != {"code", "server"} or any(len(items) != 1 for items in fields.values()):
        raise ValueError("Invalid TalkBuddy Desktop launch parameters.")
    code = fields["code"][0]
    if not CODE_PATTERN.fullmatch(code):
        raise ValueError("Invalid desktop authorization code.")
    return server_origin(fields["server"][0]), code


def protocol_command() -> str:
    """Generate an argv-safe command for this portable EXE or source checkout."""
    if getattr(sys, "frozen", False):
        executable = Path(sys.executable).resolve()
        return f'"{executable}" --connect "%1"'
    launcher = Path(__file__).resolve().parent.parent / "desktop_companion_launcher.py"
    return f'"{Path(sys.executable).resolve()}" "{launcher}" --connect "%1"'


def register_protocol() -> None:
    if os.name != "nt":
        raise OSError("Windows protocol registration is supported on Windows only.")
    import winreg
    root = rf"Software\Classes\{SCHEME}"
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, root) as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, "URL:TalkBuddy Desktop")
        winreg.SetValueEx(key, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, root + r"\shell\open\command") as key:
        winreg.SetValueEx(key, "", 0, winreg.REG_SZ, protocol_command())
