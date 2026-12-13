# Phase 39 — Windows private beta readiness

**Decision: NOT READY for private beta.** Automated checks and a packaged smoke test cannot establish real microphone/WASAPI translation, floating caption behavior, session revocation, or sustained performance. No release was published.

## Scope and handoff timeout

The Windows protocol handoff test previously timed out while its fresh child process imported `desktop_companion.single_instance`. Temporary child-process markers showed that the 10-second outer deadline elapsed during import, before `QLocalServer.listen` and before the event loop started. The import path was `single_instance → launch → desktop_bridge.live_client → audio/WebSocket modules`; URL validation did not need those modules.

`desktop_bridge.server_url` now holds the unchanged `LiveClientError` and `server_origin` validation. `launch` imports that small module; `live_client` re-exports the same symbols for existing callers. The protocol still accepts only a validated backend origin and forwards no credentials, pairing code, or capture command. The Qt socket acknowledgement and its existing bounded waits are unchanged. The affected test passed in 20 independent local Python processes after the change. The complete suite and hosted Windows result are recorded below.

## Windows portable installation and use

1. Use only the reviewed **Desktop portable build** artifact from the approved `feature/phase38-staging` GitHub Actions run. Download `TalkBuddy-Windows-portable.zip` and `SHA256SUMS.txt` through the authenticated repository workflow. There is no public installer.
2. On Windows 11 x64, compare `Get-FileHash .\TalkBuddy-Windows-portable.zip -Algorithm SHA256` with `SHA256SUMS.txt`. Keep the ZIP and checksum from the same run. The executable is unsigned; review provenance and any SmartScreen prompt without disabling Windows security.
3. Extract the entire ZIP to a folder you control. Keep `TalkBuddy.exe` beside `_internal`. Run `TalkBuddy.exe --self-test`, then `TalkBuddy.exe`. The self-test checks bundled resources and plugins; it does not record audio or contact Groq.
4. Configure the approved backend HTTPS origin in Desktop Settings. A remote HTTP address is rejected, TLS certificates are verified, and provider keys stay on the server. Pair from the hosted TalkBuddy website with its short-lived single-use code; never put the code in a URL or feedback report.
5. Select a language pair and audio source. Microphone mode needs a working Windows input device and explicit Start. System audio uses a Windows playback endpoint, may include audio from several applications, requires a separate scope confirmation, and remains captions only. No browser tab sharing is needed for native WASAPI capture.
6. Confirm the visible recording indicator before speaking. Stop from the widget or tray, then Quit to end workers and hotkeys. Minimize keeps an explicitly started session active; it does not grant new capture permission.

The supported web test targets are current desktop Chrome and Edge on Windows. Browser tab mode still uses the browser's sharing prompt and security indicator. No mobile support or application-specific audio isolation is claimed. Translation accuracy and speech output depend on the configured provider and available voice path; Azure is disabled.

## Private beta feedback and privacy

Use the [private feedback template](PHASE_38I_BETA_FEEDBACK_TEMPLATE.md) through an approved private channel. It asks for safe reproduction steps, mode, error category, phrase counts, and optional sanitized diagnostics. Do not send passwords, pairing codes, cookies, raw audio, private transcripts, meeting titles, email addresses, or device IDs. Review diagnostic exports before sharing. There is no automatic feedback upload or invented support address.

The [security review](SECURITY.md) and [release checklist](RELEASE_CHECKLIST.md) remain applicable. Registration must stay closed for public staging until explicitly approved. History and activity detection remain opt-in, and recording requires a visible, explicit action.

## Release matrix

`PASS` below is limited to the cited evidence. Mocked or packaged smoke tests do not count as real-device results.

| Requirement | Status | Evidence or blocker |
| --- | --- | --- |
| Qt protocol handoff and valid-origin restriction | PASS | Local affected test passed in 20 independent processes after import decoupling; hosted status below. |
| Full backend regression | PASS | Local `330 passed, 2 skipped`. |
| Full frontend regression, TypeScript, production build | PASS | Local `238 passed`; TypeScript and production build passed. |
| Full desktop and bridge regression | PASS | Local `146 passed` with Qt offscreen; the targeted handoff also passed 20 independent processes. |
| Python dependency integrity | PASS | Backend and desktop `pip check`: no broken requirements. |
| Python and npm dependency security audits | PASS | [CI #84](https://github.com/vedddev/Tallkbuddy/actions/runs/49114298878) passed backend pip-audit and both npm audits; [Windows build #12](https://github.com/vedddev/Tallkbuddy/actions/runs/49114405134) found no known desktop dependency vulnerabilities. Local audit requests were blocked by network permissions. |
| Hosted CI for code revision `3d96444` | PASS | [CI #84](https://github.com/vedddev/Tallkbuddy/actions/runs/49114298878): backend, frontend, desktop, and Docker jobs passed. |
| Fresh Windows portable build, smoke tests, license notices | PASS | [Build #12](https://github.com/vedddev/Tallkbuddy/actions/runs/49114405134) on `3d96444`: 146 tests, dependency audit, PyInstaller, packaged and extracted `--self-test`, notices, and artifact upload passed. Automated evidence only. |
| Fresh ZIP checksum and size | PASS | [Artifact 16676785852](https://github.com/vedddev/Tallkbuddy/actions/runs/49114405134/artifacts/16676785852). Inner ZIP SHA-256 `6df92d135017ec21e1ab7c4f567e4ddd3c3f14254d276e8060dc984ee800ce5a`; 60,327,579 bytes (57.53 MiB) ZIP and 144,749,573 bytes (138.04 MiB) extracted files. The GitHub artifact wrapper has a different checksum and size. |
| Portable helper downloaded and launched interactively | NOT VERIFIED | Project owner must test the new artifact on Windows. |
| Hosted website-to-helper pairing | NOT VERIFIED | Browser and helper interaction with an approved account. |
| Physical microphone Hindi/Marathi/English captions | NOT VERIFIED | Explicit capture and non-sensitive speech. |
| Permitted YouTube/meeting WASAPI captions | NOT VERIFIED | Explicit system-audio consent; endpoint audio may contain several apps. |
| Floating widget, tray, pause/resume/stop | NOT VERIFIED | Interactive Windows test with real capture. |
| Network interruption and bounded reconnection | NOT VERIFIED | Real hosted session and controlled interruption. |
| Website logout revokes linked desktop session | NOT VERIFIED | Test paired website and helper together. |
| 30-phrase median/P95 and failure rate | NOT VERIFIED | At least 30 real, non-sensitive phrases; no synthetic benchmark substitution. |
| 30-minute stability, CPU and RAM growth | NOT VERIFIED | Sustained hosted Windows session and OS process measurements. |
| Ball-to-logo loader and CTA interactions | NOT VERIFIED | Normal interactive Chrome/Edge visual review, including reduced motion. |
| Dark/light themes and actual waveform level | NOT VERIFIED | Browser visual review with real input; no fabricated activity. |
| Local database readiness, registration and login | PASS | Project owner reports these were demonstrated; independent log or browser evidence was not collected in Phase 39. |
| Refresh, logout and subsequent login | NOT VERIFIED | Project owner browser walkthrough. |
| Production HTTPS/WSS and secure cookie behavior | NOT VERIFIED | Hosted browser network inspection and paired helper test. |
| Public registration remains closed | NOT VERIFIED | Check deployed configuration before inviting testers. |

## Real-world test record

No new physical-device or billable provider test has been initiated in Phase 39. The owner can use non-sensitive samples and record the Windows/Chrome/Edge versions, microphone or playback endpoint type (without raw device ID), source/target language, phrase count, captions, errors, CPU/RAM, and diagnostics timings. For a 30-phrase benchmark, report median and P95 speech-end-to-caption, transcription, translation, network/queue delay, and failures separately. A 30-minute session should record memory growth and worker cleanup after Stop and Quit.

## Remaining blockers

The private beta remains **NOT READY** until the real Windows workflow, hosted security behavior, long session, and physical-device translation gates have evidence. An unsigned portable package and provider-dependent translation quality must be disclosed to invited testers. No automatic merge, public release, or deployment is part of this phase.
