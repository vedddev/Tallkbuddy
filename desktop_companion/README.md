# TalkBuddy Desktop Companion (foundation)

For manual Windows portable build, checksum, installation, privacy, and release limitations, see [Phase 35 packaging](../docs/PHASE_35_WINDOWS_PACKAGING.md). No executable is built or published automatically.

This optional Windows PySide6 application provides an explicitly started microphone or WASAPI playback-endpoint interpretation session, live captions, a system tray, settings, and in-memory account login. System audio is captions-only to prevent digital feedback. No capture starts automatically. The existing `desktop_bridge` CLI remains available.

The website's `/meeting` page can request native interpretation after both clients sign in to the same backend account. The desktop app still asks for capture consent and owns the audio streams. See [website and desktop integration](../docs/WEBSITE_DESKTOP_INTEGRATION.md) for the authenticated command relay, single-worker limit, and manual verification steps.

The Phase 33 floating widget observes the same session and finalized captions as the main window. It has compact, active, and expanded modes, a measured input-level bar, and direct session controls. On Windows, configurable RegisterHotKey shortcuts can control the same session without a keyboard hook. Press Start in the main window once during each app run before a global shortcut may start capture. System audio still requires its consent dialog on every start.

Phase 34 adds optional, locally processed Windows meeting and media **hints**. Detection is off by default. A suggestion never records or translates automatically; its Start button uses the existing authenticated session path and system-audio consent. [Phase 34 documentation](../docs/PHASE_34_INTELLIGENT_ACTIVITY_DETECTION.md) describes the supported applications, privacy limits, and manual checks.

See [Phase 33 documentation](../docs/PHASE_33_FLOATING_CAPTIONS_AND_SHORTCUTS.md) for the shortcut list, settings, and manual checks. [Phase 32 documentation](../docs/PHASE_32_SYSTEM_AUDIO_TRANSLATION.md) covers installation, privacy, routing, and the real-device checklist. Phase 31 architecture remains documented in [Phase 31 documentation](../docs/PHASE_31_DESKTOP_COMPANION.md).

# Website pairing

Register browser launch once on Windows with
`.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion --register-protocol`
from the repository root. Then use **Connect Native Helper** on `/meeting` and
paste the one-time website code into the native pairing dialog. See
`docs/WEBSITE_DESKTOP_INTEGRATION.md` for security and setup details.
