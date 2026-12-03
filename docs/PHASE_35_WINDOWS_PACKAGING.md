# Phase 35: Windows portable packaging and reliability

## Status and architecture

A manual GitHub Actions workflow prepares a **one-directory** PyInstaller package on a Windows runner. No executable was built locally, published, signed, or tested with real audio. The existing bridge CLI, backend, and browser app remain separate. The portable package includes desktop and bridge modules, `shared/languages.json`, Qt Windows platform plugins, WASAPI dependency, version metadata, and notices. It excludes the backend and secrets.

The language registry now resolves from either the source checkout or PyInstaller's bundle root. `TalkBuddy.exe --self-test` checks the bundled registry, Qt's Windows platform plugin, and PyAudioWPatch without opening a device or network connection. The workflow runs this before and after ZIP extraction. That smoke test does **not** prove microphone capture or translation.

`DesktopAuth` no longer holds its session lock during HTTP login. Logout invalidates an in-progress login and rejects/clears a session returned afterward. Server revocation still depends on backend availability; normal session expiry remains the fallback if it cannot be reached.

## Audit findings

| Severity | Finding | Resolution or limit |
| --- | --- | --- |
| High | Slow sign-in held the auth lock and raced logout. | Network login moved outside the lock; generation check and regression test added. |
| Medium | Language registry path assumed a source checkout. | Frozen resource resolution and package smoke test added. |
| Medium | Capture-thread shutdown depends on device/OS library cooperation. | Stop signalling retained; actual device-disconnect cancellation remains unverified. No unsafe forced thread termination. |
| Medium | Process-local metrics and limits do not cover multiple replicas. | Use one initial backend worker until shared enforcement exists. |
| Medium | Unsigned executable and Qt license obligations need release review. | Distribution is prepared, not published. |
| Low | Idle/active CPU and RAM have not been measured. | Manual profiling remains a gate. |

No password or cookie is written to `QSettings`. No capture begins at launch. Activity detection and history remain off by default. System audio is captions-only to prevent digital feedback. Remote backend origins require HTTPS/WSS with certificate verification; local loopback HTTP remains available for development. No provider credential is bundled. The backend must be compatible and user authentication must succeed before interpretation.

## Reproducible build and footprint

`desktop_companion/requirements-package.txt` pins direct runtime versions. The workflow pins Python 3.11, pip 26.3, setuptools 84.2.1, PyInstaller 6.22.3, pytest 8.4.2, and pip-audit 2.10.1. It runs desktop/bridge tests, `pip check`, `pip-audit`, a one-directory build, two package smoke tests, SHA-256 generation, and ZIP artifact upload. It has read-only repository permission, a 14-day artifact retention period, and no public release step. The exact installed-distribution manifest is uploaded for review. Transitive versions and runner image versions may vary; byte-for-byte reproducibility is not claimed.

In GitHub Actions, choose **Desktop portable build → Run workflow** on the intended branch. Inspect all test, audit, smoke, checksum, and size steps. This requests a build, not publication. No Docker, WSL, local PyInstaller install, or large local build is needed.

The successful workflow summary will report the ZIP download size and extracted file size separately. **Both are NOT VERIFIED until that run succeeds.** A previous local PySide6 Essentials wheel was about 82.2 MB downloaded and 208.9 MiB installed; this is not the package footprint. Idle/active CPU and RAM are **NOT VERIFIED**.

## Install and launch

1. On Windows 11 x64, download the reviewed artifact. Verify `SHA256SUMS.txt` using `Get-FileHash .\TalkBuddy-Windows-portable.zip -Algorithm SHA256`.
2. Extract the entire ZIP. Keep `TalkBuddy.exe` with its `_internal` folder. Run `TalkBuddy\TalkBuddy.exe --self-test`, then `TalkBuddy\TalkBuddy.exe`.
3. If SmartScreen warns, confirm provenance and checksum before deciding whether to run it. Do not disable Windows protections. The binary is **unsigned**.
4. In Settings, enter the backend origin. `http://127.0.0.1:8000` is permitted for local development; a remote backend must use valid `https://`. Sign in with an existing account. Passwords are not persisted.
5. Select a physical microphone or playback endpoint and languages. System audio can contain multiple applications. Start capture explicitly and accept the system-audio disclosure when applicable. Activity detection is separately opt-in.
6. Stop and Quit from the tray to release workers, audio streams, WebSocket and hotkeys.

Development launch without packaging or recording:

```powershell
cd F:\talkbuddy
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

The app requires Windows 11 x64, a compatible microphone or WASAPI endpoint, a separately deployed TalkBuddy backend, network access, and an account. VB-CABLE is not required for ordinary desktop capture. Backend Groq and optional Azure keys belong on the server.

## Manual Windows verification — NOT VERIFIED

Real recording and paid provider traffic require explicit user authorization. Record OS, device, backend type, language pair, errors, cleanup, and measured CPU/RAM without logging speech or credentials.

1. Launch source app and packaged app, sign in, confirm no recording on launch.
2. Start a physical microphone session and verify English-to-Hindi and English-to-Marathi original and translated captions. Check speech playback only if configured and safe.
3. Pause/resume, stop during processing, disconnect the device, and verify no stale audio or orphan stream.
4. Select system audio, accept the scope disclosure, play non-sensitive YouTube audio, confirm floating captions and captions-only routing. Minimize to tray and switch apps.
5. Test start/stop, pause/resume, caption visibility, Open, and emergency-stop hotkeys; confirm no duplicate session.
6. Opt in to activity detection, test meeting/media suggestions, dismiss and confirm cooldown and no automatic capture.
7. Interrupt network and restore it. Check recovery without duplicate phrase submission or automatic restart after Stop.
8. Logout and Quit. Confirm workers, playback, socket, detection timer and hotkeys terminate. Restart and confirm no automatic recording.
9. Profile idle and active CPU/RAM and compare source and extracted package.

Mocked tests do not prove real microphone, WASAPI, floating-window, tray, or backend behavior. HTTPS/WSS, database backup restore, long sessions, and provider failure handling remain separate release gates.

## Troubleshooting and distribution

- **Missing languages/Qt plugin:** run `--self-test`, keep `_internal` beside the executable, and rebuild a failed package.
- **Login fails:** verify backend origin, account, TLS certificate and server health. Remote plain HTTP is intentionally rejected.
- **No audio:** re-enumerate devices, check Windows permissions and exclusive-mode conflicts. Indices can change.
- **No translated speech:** system-audio mode is intentionally captions-only. Microphone speech also requires a compatible configured TTS path and safe output.
- **SmartScreen:** this preview is unsigned. Verify workflow provenance and SHA-256; signing is a future release decision.

For a future GitHub Release, attach the reviewed ZIP, checksum, dependency manifest, release notes, installation and privacy instructions. Review the exact Qt/PyInstaller/runtime wheel license obligations before publication. No automatic release step exists. TalkBuddy is not production-ready while manual release gates remain unverified.

## Automated verification

Local results: backend **297 passed, 2 skipped**; frontend **198 passed** with two Vitest workers; TypeScript check and production build **PASS**; desktop and bridge suite **120 passed**; Python compilation, backend and desktop `pip check`, source `--self-test`, and `git diff --check` **PASS**. The initial parallel frontend run hit four 5-second timeouts; a second unrestricted run hit one, while the bounded-worker run passed all 198 without changing tests or timeouts. This points to local test scheduling contention and needs hosted confirmation.

Local `pip-audit` could not query PyPI because the development sandbox denied outbound sockets (`WinError 10013`). The audit remains mandatory in the manual Windows build workflow; dependency advisory status is **NOT VERIFIED** locally. PyInstaller was not installed locally, so the Windows package build, size report, extracted smoke test, real audio, and resource measurements are **NOT VERIFIED** until a hosted build or authorized manual test is observed.
