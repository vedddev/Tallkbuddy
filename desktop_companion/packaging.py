"""Read-only checks for a packaged desktop build."""

from __future__ import annotations

from pathlib import Path
import sys

from desktop_bridge.config import language_registry_path, load_language_registry


APP_VERSION = "0.1.0"


def self_test(*, require_frozen: bool = False) -> None:
    if require_frozen and not getattr(sys, "frozen", False):
        raise RuntimeError("The packaging smoke test requires a frozen executable.")
    registry = language_registry_path()
    if not registry.is_file() or not load_language_registry():
        raise RuntimeError("The shared language registry is missing or empty.")
    if getattr(sys, "frozen", False) and not (registry.parent.parent / "THIRD_PARTY_NOTICES.txt").is_file():
        raise RuntimeError("Third-party license notices are missing.")
    from PySide6.QtCore import QLibraryInfo
    from PySide6.QtWidgets import QApplication  # noqa: F401 - verifies Qt runtime imports
    from desktop_companion.loopback_capture import _backend

    plugin_dir = Path(QLibraryInfo.path(QLibraryInfo.LibraryPath.PluginsPath)) / "platforms"
    if not (plugin_dir / "qwindows.dll").is_file():
        raise RuntimeError("Qt Windows platform plugin is missing.")
    _backend()
