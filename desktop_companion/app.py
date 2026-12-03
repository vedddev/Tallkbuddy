"""Explicit native application entry point; nothing starts at Windows login."""

import os
import sys


def main(argv: list[str] | None = None) -> int:
    if os.name != "nt":
        print("TalkBuddy Desktop is currently supported on Windows only.", file=sys.stderr)
        return 1
    if "--self-test" in (argv if argv is not None else sys.argv[1:]):
        try:
            from desktop_companion.packaging import self_test
            self_test(require_frozen=getattr(sys, "frozen", False))
        except (ImportError, RuntimeError, ValueError, OSError) as exc:
            print(f"Desktop package check failed: {exc}", file=sys.stderr)
            return 1
        print("Desktop package check passed: shared languages, Qt platform, and WASAPI support.")
        return 0
    try:
        from PySide6.QtWidgets import QApplication
        from desktop_companion.window import CompanionWindow
    except ImportError:
        print("PySide6 Essentials is not installed. See docs/PHASE_31_DESKTOP_COMPANION.md.", file=sys.stderr)
        return 1
    application = QApplication(argv if argv is not None else sys.argv)
    application.setApplicationName("TalkBuddy Desktop")
    application.setQuitOnLastWindowClosed(False)
    window = CompanionWindow(application)
    window.show()
    return application.exec()

