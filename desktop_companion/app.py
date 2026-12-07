"""Explicit native application entry point; nothing starts at Windows login."""

import os
import sys


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if os.name != "nt":
        print("TalkBuddy Desktop is currently supported on Windows only.", file=sys.stderr)
        return 1
    if args == ["--register-protocol"]:
        try:
            from desktop_companion.launch import register_protocol
            register_protocol()
        except (OSError, ValueError) as exc:
            print(f"TalkBuddy protocol registration failed: {exc}", file=sys.stderr)
            return 1
        print("TalkBuddy Desktop browser launch is registered for this Windows account.")
        return 0
    connect: str | None = None
    if len(args) == 2 and args[0] == "--connect":
        try:
            from desktop_companion.launch import parse_connect_uri
            connect = parse_connect_uri(args[1])
        except ValueError:
            print("Invalid TalkBuddy Desktop launch request.", file=sys.stderr)
            return 1
    elif args and args != ["--self-test"]:
        print("Unsupported TalkBuddy Desktop arguments.", file=sys.stderr)
        return 1
    if args == ["--self-test"]:
        try:
            from desktop_companion.packaging import self_test
            self_test(require_frozen=getattr(sys, "frozen", False))
        except (ImportError, RuntimeError, ValueError, OSError) as exc:
            print(f"Desktop package check failed: {exc}", file=sys.stderr)
            return 1
        print("Desktop package check passed: shared languages, Qt platform, and WASAPI support.")
        return 0
    try:
        from PySide6.QtWidgets import QApplication, QSystemTrayIcon
        from desktop_companion.window import CompanionWindow
    except ImportError:
        print("PySide6 Essentials is not installed. See docs/PHASE_31_DESKTOP_COMPANION.md.", file=sys.stderr)
        return 1
    application = QApplication([sys.argv[0]])
    application.setApplicationName("TalkBuddy Desktop")
    application.setQuitOnLastWindowClosed(False)
    window = CompanionWindow(application)
    if connect is not None:
        if not QSystemTrayIcon.isSystemTrayAvailable():
            window.show()  # Never leave a connected helper with no visible controls.
        window.connect_from_website(connect)
    else:
        window.show()
    return application.exec()
