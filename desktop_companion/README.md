# TalkBuddy Desktop Companion (foundation)

This optional Windows PySide6 application provides an explicitly started microphone or WASAPI playback-endpoint interpretation session, live captions, a system tray, settings, and in-memory account login. System audio is captions-only to prevent digital feedback. No capture starts automatically. The existing `desktop_bridge` CLI remains available.

The Phase 33 floating widget observes the same session and finalized captions as the main window. It has compact, active, and expanded modes, a measured input-level bar, and direct session controls. On Windows, configurable RegisterHotKey shortcuts can control the same session without a keyboard hook. Press Start in the main window once during each app run before a global shortcut may start capture. System audio still requires its consent dialog on every start.

See [Phase 33 documentation](../docs/PHASE_33_FLOATING_CAPTIONS_AND_SHORTCUTS.md) for the shortcut list, settings, and manual checks. [Phase 32 documentation](../docs/PHASE_32_SYSTEM_AUDIO_TRANSLATION.md) covers installation, privacy, routing, and the real-device checklist. Phase 31 architecture remains documented in [Phase 31 documentation](../docs/PHASE_31_DESKTOP_COMPANION.md).

