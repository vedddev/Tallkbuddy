# Phase 34 — Intelligent meeting and media activity suggestions

## Implemented architecture

`desktop_companion/activity_detection.py` reads a low-frequency Windows process snapshot and the foreground window for **supported executable names only**. It uses Win32 `CreateToolhelp32Snapshot` / `Process32FirstW` / `Process32NextW`, `GetForegroundWindow`, and `GetWindowTextW`. The process snapshot handle is closed after every scan. A six-second Qt timer schedules each scan on the existing bounded background task mechanism so the GUI is not blocked. Detection is **off by default** and runs while the main window is minimized to the tray only after the user enables it.

The detector retains only a small set of supported process names and a transient foreground title during classification. Titles are read only when the foreground process is a supported browser or application. Titles are never shown, logged, sent to the backend, or stored in settings. No browser history, messages, screen pixels, keyboard data, microphone samples, or audio is inspected. The code adds no dependency and no new AI request.

`activity_notice.py` displays a small focus-preserving suggestion with only an application category, possible activity label, selected languages and source, Start translation, Not now, Dismiss, and Settings. It has dark/light styling and no private meeting title. Its Start action calls `CompanionWindow.start_session`, which remains the **only** capture and translation worker entry point. Authentication, source availability, target-language validation, duplicate-session protection, and the existing per-start system-audio consent prompt remain in force. System audio still requests captions only. The floating caption widget appears when configured. Detection alone cannot activate recording.

## Confidence and supported hints

| Hint | Classification | Meaning |
| --- | --- | --- |
| Teams, Zoom, VLC, Windows Media Player, or Spotify process running | Application detected | Only the process exists. No suggestion is shown. |
| Foreground Teams or Zoom window with meeting/call/webinar in the title | Possible meeting | The title is a hint, not proof of a live call. |
| Foreground supported browser title containing Google Meet | Possible meeting | No browser tab identity or meeting participation is verified. |
| Foreground supported browser title containing YouTube | Possible media playback | Playback may be paused or absent. |
| Foreground VLC, Windows Media Player, or Spotify window with a non-generic title | Possible media playback | Loaded content is possible; audio output is not verified. |

Supported browsers for these hints are Chrome, Edge, Firefox, and Brave. Other activity is classified as unknown or inactive. Process names and titles can differ across application versions; classification is deliberately conservative. The detector does **not** isolate audio by application. The Phase 32 system-audio source still captures the selected Windows playback endpoint, which can contain several applications.

Windows Core Audio exposes session enumeration through [IAudioSessionManager2](https://learn.microsoft.com/en-us/windows/win32/api/audiopolicy/nf-audiopolicy-iaudiosessionmanager2-getsessionenumerator), but its endpoint COM lifecycle and session-list completeness require separate native implementation and verification. Phase 34 does not claim audio-session or actual playback detection. A process/window hint cannot establish that audio is audible.

## Notifications and settings

Two matching scans are required before a suggestion. The default cooldown is 300 seconds, configurable from 30 to 3600 seconds. The policy suppresses duplicates in the same activity period, honors per-application Not now/dismiss, suppresses suggestions during an active interpretation session, and resets dismissal after the activity has ended. If an earlier suggested activity appears to end while interpretation remains active, TalkBuddy may show a **Stop interpretation** reminder; it never stops capture automatically. The existing tray and floating recording indicators remain visible. The emergency-stop shortcut retains its Phase 33 behavior.

Settings allow local detection opt-in, meeting/media suggestions, per-application categories, cooldown, default target language, default microphone/system source, and the existing floating-widget preference. Only these non-sensitive preferences are saved through `QSettings`; no activity history, title, transcript, audio, cookie, or credential is persisted. Changing a default language or capture source is disabled while a session is active. Logout hides suggestions and cannot authorize a new session. Quit stops the poll timer and any in-flight task finishes under the existing bounded task cleanup.

## Local resource observation

On this Windows development machine, 20 **read-only** process/foreground scans took **7.24 ms average, 7.84 ms p95, and 17.68 ms maximum**. This is a one-time local sample, not a sustained CPU, memory, battery, or production benchmark. The timer interval is six seconds and no worker is started while detection is disabled. Active-session CPU/RAM and long-running overhead remain **NOT VERIFIED**.

## Automated verification

Synthetic/offscreen tests cover classification, false positives, browser and media hints, debounce, cooldown, dismissal, disabled settings, preference persistence, Win32 handle cleanup, unsupported API behavior, no unrelated title read, notification lifecycle, explicit Start/auth, system-audio consent, active-session suppression, and optional stop reminder. No test captures audio or makes paid provider requests.

Results: desktop companion and bridge **116 passed**; backend **297 passed, 2 skipped**; frontend **198 passed**; TypeScript check and production frontend build **PASS**. Python source compilation in memory, `pip check`, and `git diff --check` passed. These automated results do not prove live meeting/media detection or translation.

## Manual Windows verification — NOT VERIFIED

From `F:\talkbuddy` in PowerShell:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

1. Launch, sign in, and confirm no activity scan or recording starts before enabling detection in Settings.
2. Enable detection and meeting suggestions. Open Teams, Zoom, or a Google Meet browser window. Confirm an application-only hint does not claim a live call. Confirm a possible-meeting suggestion only when the conservative foreground title rule matches.
3. Dismiss or choose Not now. Observe the same activity for over two poll intervals and confirm no duplicate notification; check the configured cooldown.
4. Enable media suggestions. Open a non-sensitive YouTube window, VLC, Windows Media Player, or Spotify. Confirm the UI says *possible* activity and does not claim verified playback.
5. Select the intended source and Hindi or Marathi target. Click Start translation. For system audio, read and accept or decline the separate scope consent prompt. Confirm no capture on decline. On acceptance, check the existing floating captions, status, and tray indication. Real provider calls require explicit user authorization and configured credentials.
6. Minimize to tray and switch applications. Confirm low-frequency suggestions still work and never start audio automatically. Check an optional stop reminder when the previous activity ends; verify it does not stop capture until clicked.
7. Test global shortcuts and Ctrl+Shift+X emergency stop. Quit and confirm the process, audio/network worker, activity timer, and hotkeys terminate. Restart and verify there is no automatic recording.

## Remaining limits

Real Windows notifications, process-name variants, foreground-title patterns, multi-monitor placement, sustained resource use, audio-session state, real microphone/system capture, and AI translation remain unverified in this phase. Browser-tab identification, application-specific audio isolation, silent recording, automatic translation, meeting join, and startup registration were not implemented. No merge or deployment was performed.
