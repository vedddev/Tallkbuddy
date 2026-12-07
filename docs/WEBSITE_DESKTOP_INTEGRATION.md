# Website and native desktop interpretation

The `/meeting` workspace opens in **Native Desktop Mode** and offers the existing **Browser Tab Mode** as an explicit fallback. The browser mode retains `getDisplayMedia()` and Chrome's sharing indicator. Native mode makes no media-capture browser API call. It sends bounded, authenticated commands to FastAPI for the signed-in TalkBuddy Desktop companion. The desktop app uses its existing microphone or WASAPI endpoint capture, VAD, authenticated translation WebSocket, and floating captions. Endpoint loopback can include audio from multiple apps; it does not isolate YouTube, Meet, Zoom, or Teams. System audio remains captions-only.

## Relay and security

- The browser authenticates with its existing HttpOnly cookie and CSRF header. A short-lived, single-use pairing code creates a separate in-memory desktop session for the same account. Neither session cookie enters a URL or browser storage.
- After desktop sign-in, it registers a process-local lease and receives a random proof held only in desktop memory. It refreshes presence and actual capture state about every two seconds. The website polls status about every three seconds while the native panel is visible.
- Browser commands require authentication, CSRF, a trusted Origin, a supported language, and a bounded per-user rate limit. Commands are stored only in an eight-item in-memory queue and are tied to the authenticated user. The desktop must present its lease proof to receive and acknowledge a command. No audio, transcripts, credentials, or device identifiers enter the relay.
- A website Start request selects the requested audio source and languages in the desktop app, then waits for explicit native consent. The main window opens only if device configuration needs attention. Microphone mode has a dedicated consent prompt; system audio uses the existing endpoint-scope prompt. The desktop rejects duplicate starts and unavailable devices. Only the native app opens capture streams or a translation WebSocket.
- Desktop logout and quit stop polling; leases also expire after 15 seconds if the app disappears. Capture and hotkey cleanup remain in the existing session lifecycle. Hiding the floating widget while capture is active is prevented if the tray indicator is unavailable.

The relay is **process-local** and supports the documented single-worker initial backend deployment. A multi-worker or multi-replica deployment needs a shared authenticated command transport before this feature can be relied upon. Presence means that a companion signed into the same account is reachable; it does not prove that companion is on the same physical computer. The native consent prompt prevents a website command from silently starting capture elsewhere. No public portable desktop installer exists; the panel provides local setup guidance.

## Local manual verification — NOT VERIFIED

1. Start the documented backend and frontend on the same origin or development proxy. Register the protocol once with the command below. Sign in to the website.
2. Open `/meeting`, select Native Desktop Mode, click **Connect Native Helper**, approve the browser launch prompt, and paste the one-time code into the native pairing dialog. Wait for **Connected**. Choose system audio and Hindi. Press Start. Decline the native consent prompt and verify that no capture starts. Press Start again, approve, and confirm the floating widget and visible recording indicator.
3. Play non-sensitive speech in a YouTube tab and then another Windows app using the selected playback endpoint. Check finalized native captions, pause/resume/stop from the website, and cleanup in the desktop app. Repeat with Marathi and a physical microphone. Do not infer application-specific audio isolation from endpoint capture.
4. Minimize to tray, expand captions from the website, then stop. Sign out or quit the desktop app and confirm the website becomes unavailable within the lease timeout.
5. Switch to Browser Tab Mode. Confirm Chrome's normal sharing prompt and indicator remain. Confirm that switching away from an active browser session asks before stopping it.
6. Test separate browser/desktop users, stale or revoked sessions, invalid CSRF, untrusted Origin, invalid language, duplicate Start, unavailable source, backend restart, and temporary disconnection.

Automated tests use mocked desktop and browser APIs. They do not establish live Windows capture, YouTube background audio, cross-app widget placement, provider translation, or production deployment. These automated checks did not initiate audio capture or paid provider requests.

## Website connection setup

The Live Meeting page now offers **Connect Native Helper**. On Windows, register
the `talkbuddy://` handler once from the repository root:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion --register-protocol
```

A reviewed portable build can register itself with `TalkBuddy.exe --register-protocol`
from its extracted folder. Keep the installed or extracted path stable after
registration. The browser may ask permission to open TalkBuddy Desktop. The
helper starts in the tray without showing its full dashboard when a tray is
available. A small pairing dialog asks for the one-time code shown on the
website; paste it within 60 seconds. The protocol URL contains only the backend
origin, not the code, password, cookie, or provider key. The website and helper
then have separate server-side sessions. Sign out in the helper to revoke its
session. Registering the protocol modifies only the current user's Windows
protocol association and is an explicit setup action.

The code is issued only to a signed-in website user with a valid CSRF token and
trusted Origin. It is single-use, kept as a hash in bounded process memory,
expires after 60 seconds, and cannot be redeemed after the initiating browser
session is revoked. Exchange attempts are rate-limited. The desktop session
token stays in desktop process memory. Pair only with the backend origin you
expect; the native dialog shows the origin before accepting the code.

The browser cannot reliably query Windows protocol registration directly.
TalkBuddy reports **Connected** only after the helper has exchanged the code,
registered with the authenticated relay, and sent status. If that does not
happen, the panel reports an error and shows setup guidance. Browser Tab Mode
remains available. Starting native capture still requires the desktop consent
prompt; the connection step itself never records audio.

The authorization broker and command relay are process-local. Use a single
backend worker until a shared, authenticated relay is implemented. A newly
launched helper may conflict with an older disconnected instance; quit the old
instance from the tray before reconnecting. This flow has automated coverage,
but a real Windows browser-to-helper launch must be verified separately.
