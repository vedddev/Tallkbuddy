# Phase 31: Windows Desktop Companion foundation

## Status

**Implemented in code:** a separate `desktop_companion/` package with a native PySide6 window, tray menu, dark/light styling, account login, language and device selectors, non-sensitive settings, lifecycle state model, and a reusable connection factory. The existing `desktop_bridge` CLI remains unchanged.

**Not yet activated:** live Start and Stop controls in the new window. The tray Start action is also disabled. There is no GUI capture worker or background interpretation session in this phase, so the application must not claim to be listening. The existing explicit `desktop_bridge.main translate-live` CLI continues to provide its separate experimental microphone-to-cable path.

**Verification boundary:** an offscreen Qt window opens and closes, the UI worker and controls pass automated tests, and the existing bridge enumerates Windows devices. Native tray behavior, a real backend login, idle resource use, and interactive Windows shutdown remain **NOT VERIFIED**. After explicit approval, PySide6 Essentials was installed only into the existing desktop virtual environment. No new system service, startup entry, driver, or installer was created.

## Architecture

| Module | Responsibility |
| --- | --- |
| `desktop_companion/app.py`, `__main__.py` | Explicit Windows launch, Qt application lifecycle. |
| `window.py`, `theme.py` | Compact desktop interface, dark/light styling, accessible Qt controls, settings dialog. |
| `tray.py`, `tray_model.py` | Open, Settings, Quit and guarded Start/Stop menu policy; minimize is distinct from Quit. |
| `settings.py` | Validate and save non-sensitive preferences with Qt `QSettings`. Device indices are session-only because Windows may reassign them. |
| `auth.py` | Reuse bridge login/logout; hold HTTP-only session cookie in an `httpx.Client` in process memory only. |
| `backend.py` | Construct the existing `TranslationConnection`; no new WebSocket protocol. |
| `devices.py` | Read-only `sounddevice` enumeration via the bridge, with host API, rate, channel capability, current default, and virtual-cable labeling. |
| `audio_sources.py` | Microphone capture adapter and a protocol boundary for a future consent-based WASAPI loopback source. |
| `session.py` | Thread-safe Idle, Connecting, Listening, Processing, Paused, Stopping, Disconnected, Error states. Listening requires explicit capture-start confirmation. |
| `workers.py` | Run login/logout and device queries off the Qt UI thread. |

The desktop UI does not create a WebSocket or microphone stream at startup. It also does not start one when a device is selected. Live controls remain disabled until a bounded GUI capture/translation worker can guarantee cancellation, phrase ordering, and cleanup. No audio or transcript is persisted. History is off and its switch is disabled in this foundation, since an owned consent-aware history session is not yet wired to the UI.

## Dependencies and footprint review

`desktop_companion/requirements.txt` reuses `desktop_bridge/requirements.txt` and pins `PySide6-Essentials==6.12.0`, which supplies the Qt modules used by the native window and tray without the optional Addons bundle. Official PyPI release files list the Windows x64 Essentials wheel at **82.2 MB** and the matching shiboken6 wheel at **1.3 MB** download size. Installed size, cache use, and idle RAM are not measured here. The full PySide6 distribution also pulls Addons, so it was deliberately avoided. [PySide6 Essentials release](https://pypi.org/project/PySide6-Essentials/), [shiboken6 release](https://pypi.org/project/shiboken6/), [PySide6 package description](https://pypi.org/project/PySide6/).

The user approved the optional install. PySide6 Essentials and shiboken6 are installed in `desktop_bridge/.venv`; their measured installed package directories occupy **208.9 MiB** and **3.0 MiB**, respectively. This excludes package-manager cache and other dependencies. Installation was isolated to that environment. To reproduce it in another environment:

```powershell
# From F:\talkbuddy:
.\desktop_bridge\.venv\Scripts\python.exe -m pip install -r .\desktop_companion\requirements.txt
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

The companion launch uses the existing Python environment and requires Windows. It does not modify Windows default audio devices or register itself for startup.

## Authentication and backend communication

The user explicitly enters an email and password in the native window. The password field is cleared immediately after Sign in is pressed. `DesktopAuth` calls the existing bridge login flow with an `Origin` header matching the validated server origin. Remote servers require HTTPS, and the existing WebSocket client uses WSS, the in-memory HTTP-only cookie, and the same Origin. URLs containing credentials, paths, queries, or fragments are rejected. The session cookie and CSRF cookie are never saved in `QSettings`; no token is placed in a URL. No separate desktop authentication bypass was added.

The UI label says **Sign-in accepted · no active WebSocket** after login; it does not claim an ongoing connection. Logout detaches the in-memory client, attempts backend session revocation using its CSRF cookie, clears cookies, and closes the client. Quit waits for bounded login/logout/device tasks to finish, then attempts logout. If the backend is unavailable during logout, server-side revocation cannot be confirmed; the cookie is still cleared locally and the backend's normal session expiry applies. Re-authentication is required on every new app launch. Persistent credentials are unnecessary, so Windows Credential Manager is not used.

`BackendConnectionFactory` can create the existing bridge `TranslationConnection` after login. It inherits the current JSON `start`, binary complete WAV phrase, ordered result, Origin, rate-limit, and provider behavior. It does not open the socket until a future live worker explicitly enters it. Reconnection must not replay uncertain phrases; that worker is outside this foundation phase.

## Tray and session lifecycle

The tray menu contains Open TalkBuddy, Start interpretation, Stop interpretation, Settings, and Quit. Start and Stop are disabled until the GUI has a supported capture worker. Closing the main window hides it only when a tray is available and **Minimize to tray** is enabled; otherwise it requests Quit. Quit is explicit and clears account state. No microphone capture or audio playback exists in the native window yet, so the recording indicator remains **Idle · microphone off**. The state model rejects duplicate starts and does not enter Listening until capture reports that it actually started.

## Security and privacy

- No automatic capture, startup registration, meeting detection, system loopback, global shortcut, floating caption, or background translation was added.
- Device discovery queries capabilities only and does not open streams. CABLE Output is labeled as a virtual recording source and rejected as a physical microphone source to reduce feedback risk.
- Windows device indices are shown but not persisted across launches. A changed index is never silently reused.
- The server URL, language choices, theme, and minimize-to-tray preference may be saved; credentials, device IDs, audio, transcript content, and history consent are not saved.
- Audio and provider calls remain behind the existing authenticated bridge and backend protections. No browser CSRF or Origin behavior changed.

## Automated verification

- New companion plus existing bridge tests: **64 passed** (13 new, 51 existing). The three Qt tests use the offscreen platform and mock device enumeration; no provider calls or capture streams are opened.
- Backend: **297 passed, 2 skipped**. Frontend: **198 passed**. TypeScript and production build: **PASS**. Python compilation: **PASS**. Backend and desktop `pip check`: **PASS**. `git diff --check`: **PASS**.
- Offscreen Qt: imports, opens, renders, scrolls and closes successfully; background task completion and quit cleanup pass. This is automated UI verification, not an interactive native Windows tray or audio test.
- Read-only Windows audio enumeration: **PASS**. Current enumeration includes AB13X USB and Realtek microphones, plus VB-CABLE recording and playback endpoints. Device indices can change and are never hardcoded.

## Manual Windows verification checklist (not yet performed)

1. Run `python -m desktop_companion` from the installed desktop virtual environment on the interactive Windows desktop.
2. Confirm dark and light modes, keyboard navigation, focus visibility, long device names, Settings dialog, and native window scaling.
3. Check tray Open, Settings, minimize, and Quit. Confirm no startup entry is created and no microphone indicator turns on.
4. Refresh devices, disconnect a microphone, and refresh again. Check that selection resets rather than silently moving to another index.
5. Sign in to a local backend, confirm the label says no active WebSocket, then sign out. Verify server-side logout if backend access is available.
6. Confirm Start remains disabled, history remains off, and no audio or transcript appears on disk.
7. Measure idle CPU, RAM, and on-disk install footprint on the target laptop.

## Remaining limitations

Interactive native appearance, tray behavior, a real backend login, idle CPU/RAM, and shutdown on the user's desktop still need manual verification. The GUI does not yet perform live interpretation, system audio capture, output playback, global shortcuts, floating captions, meeting detection, or background translation. Those capabilities require a separate consent-aware live worker with bounded queues, cancellation, cleanup, and real-device testing. No production readiness or meeting-app compatibility claim is made.
