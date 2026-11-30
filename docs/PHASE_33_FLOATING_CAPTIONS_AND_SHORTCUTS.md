# Phase 33 — Floating captions and global shortcuts

## Implementation and boundaries

The optional `desktop_companion` now has a frameless Qt tool window with a compact idle view, an active view, and an expanded caption view. It observes `CompanionWindow`'s existing `SessionController` and `LiveWorker`. The widget calls the same Start, Pause/Resume, Stop, Copy, Clear, and Open methods as the main window. It does not create an audio stream, socket, provider request, or second interpretation session. The existing bounded finalized caption pipeline supplies both windows; the floating view retains at most 60 original and 60 translated text blocks in memory. Translated-only and bilingual display are selectable. No interim text or invented activity is shown.

The widget is a Qt `Tool` window with `WindowDoesNotAcceptFocus`, optional `WindowStaysOnTopHint`, and no separate taskbar entry. The status dot and tray icon turn red only while capture is active; amber indicates connecting/paused/stopping. Hiding the expanded captions leaves the compact recording indicator visible. The audio bar uses the existing measured level signal and clears on pause or stop. A one-second timer supplies session duration; idle rendering does not run a separate timer. Width, opacity, font size, top/bottom default placement, dark/light colors, drag position, and reset position are configurable. Dragging clamps the widget to a visible screen; an offscreen saved position returns to the primary display. Point-size fonts and Qt screen geometry support DPI scaling, but multi-monitor behavior needs physical verification.

Caption expansion uses a 160 ms opacity change only when Windows client-area animations are enabled. The Windows [client-area animation preference](https://learn.microsoft.com/en-us/windows/win32/winauto/client-area-animation) disables it. The widget never animates each arriving phrase.

## Shortcuts and privacy

Windows [RegisterHotKey](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey) registers only these five combinations by default:

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+Space | Start or stop |
| Ctrl+Shift+P | Pause or resume |
| Ctrl+Shift+T | Expand or collapse captions |
| Ctrl+Shift+B | Open the main window |
| Ctrl+Shift+X | Emergency stop |

Shortcuts can be edited or disabled in Settings. A duplicate or OS-level registration conflict produces an error; registered keys are released on Quit. The app uses no global keyboard hook and reads no ordinary typing. Repeated non-emergency dispatches within 350 ms are ignored. The emergency stop is never debounced.

Global Start requires a signed-in, configured source **and** a previous explicit Start in the main window or widget during the current app run. Changing the selected capture source or device, signing out, an unexpected failure, and quitting revoke that shortcut authorization. System audio still asks for explicit confirmation on every start and can include audio from multiple applications using that playback endpoint. There is no automatic capture on startup or after a crash. History remains off, audio is not saved, and captions are cleared on logout. `QSettings` stores only UI preferences, not cookies, passwords, audio, or transcripts.

The widget can remain visible while the main window is minimized to the tray. This is an overlay beside Meet, Teams, Zoom, YouTube, and other applications; it is not an integration with those applications and does not isolate their audio. System audio remains captions-only. Quitting stops the shared worker and unregisters hotkeys.

## Launch and manual Windows checklist

From `F:\talkbuddy` in PowerShell, with the existing desktop environment and backend configured:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_bridge.main devices
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

No new package or local model was installed for Phase 33. The existing PySide6 Essentials installation is reused. Backend startup and sign-in follow the Phase 32 guide. Do not use real meeting audio or paid AI calls without user authorization.

Manual checks — **NOT VERIFIED** in this implementation environment:

1. Launch and sign in. Confirm the floating widget appears without capturing audio. Change dark/light theme, caption mode, width, opacity, font size, always-on-top, and top/bottom placement; drag it between monitors and reset its position. Check scaling at each monitor DPI.
2. Select system audio and Hindi target. Play a non-sensitive spoken YouTube video. Explicitly press Start, accept the system-audio consent prompt, and compare finalized captions in the floating and main windows. Repeat for Marathi. Confirm translated audio is not played into the captured endpoint.
3. Minimize the main window and switch between Windows applications. Confirm that the widget and tray display recording status and that only one session continues.
4. Test each global shortcut, including conflict handling by assigning a shortcut another application already owns. Verify that global Start does nothing before a prior explicit Start in this app run. Change source/device and check that the authorization is revoked.
5. Pause and resume; confirm the activity bar clears when paused. Stop with Ctrl+Shift+X. Quit from the tray and confirm capture, socket, worker, and shortcuts are gone. Restart and verify no automatic recording.
6. Inspect Unicode rendering for Hindi, Marathi, Japanese, and other configured languages, plus long captions and translated-only mode.

## Automated results and limits

Phase 33 added mocked/offscreen checks for shortcut parsing, duplicate and OS conflict handling, registration rollback, native-message dispatch, dispatch debounce, emergency stop, widget state, recording indication, Unicode captions, bounded memory, theme, position, preference persistence, shared session behavior, sign-out cleanup, and prior-Start authorization. Results: desktop bridge and companion **91 passed**; backend **297 passed, 2 skipped**; frontend **198 passed**. TypeScript check, production build, Python compilation, `pip check`, and `git diff --check` passed. These checks do **not** prove that Windows receives `WM_HOTKEY`, that the overlay stays above a full-screen app, that physical audio is captured, or that translated captions arrive from a live provider.

No real microphone, system audio, provider, or active-session CPU/RAM measurement was performed. Idle and active resource use on the target laptop remain unverified. The audio worker and network limitations documented in Phase 32 still apply. No application-specific capture, meeting detection, startup registration, installer, or automatic recording was added.
