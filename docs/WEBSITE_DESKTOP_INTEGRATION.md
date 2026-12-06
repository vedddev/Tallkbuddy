# Website and native desktop interpretation

The `/meeting` workspace opens in **Native Desktop Mode** and offers the existing **Browser Tab Mode** as an explicit fallback. The browser mode retains `getDisplayMedia()` and Chrome's sharing indicator. Native mode makes no media-capture browser API call. It sends bounded, authenticated commands to FastAPI for the signed-in TalkBuddy Desktop companion. The desktop app uses its existing microphone or WASAPI endpoint capture, VAD, authenticated translation WebSocket, and floating captions. Endpoint loopback can include audio from multiple apps; it does not isolate YouTube, Meet, Zoom, or Teams. System audio remains captions-only.

## Relay and security

- Both clients independently authenticate to the same backend account. The browser uses its existing HttpOnly cookie and CSRF header. The desktop app uses its existing in-memory cookie and CSRF cookie; neither is sent in a URL or exposed to frontend JavaScript.
- After desktop sign-in, it registers a process-local lease and receives a random proof held only in desktop memory. It refreshes presence and actual capture state about every two seconds. The website polls status about every three seconds while the native panel is visible.
- Browser commands require authentication, CSRF, a trusted Origin, a supported language, and a bounded per-user rate limit. Commands are stored only in an eight-item in-memory queue and are tied to the authenticated user. The desktop must present its lease proof to receive and acknowledge a command. No audio, transcripts, credentials, or device identifiers enter the relay.
- A website Start request selects the requested source and target in the desktop app, raises the native window, and waits for explicit consent. Microphone mode has a dedicated consent prompt; system audio uses the existing endpoint-scope prompt. The desktop rejects duplicate starts and unavailable devices. Only the native app opens capture streams or a translation WebSocket.
- Desktop logout and quit stop polling; leases also expire after 15 seconds if the app disappears. Capture and hotkey cleanup remain in the existing session lifecycle. Hiding the floating widget while capture is active is prevented if the tray indicator is unavailable.

The relay is **process-local** and supports the documented single-worker initial backend deployment. A multi-worker or multi-replica deployment needs a shared authenticated command transport before this feature can be relied upon. Presence means that a companion signed into the same account is reachable; it does not prove that companion is on the same physical computer. The native consent prompt prevents a website command from silently starting capture elsewhere. No portable desktop installer or protocol-handler registration is currently available; if the companion is absent, the page gives the local launch command and does not claim an install download exists.

## Local manual verification — NOT VERIFIED

1. Start the documented backend and frontend on the same origin or development proxy. Launch `./desktop_bridge/.venv/Scripts/python.exe -m desktop_companion` on Windows and sign in with the same account as the website.
2. Open `/meeting`, select Native Desktop Mode, and wait for **Desktop: idle**. Choose system audio and Hindi. Press Start. Decline the native consent prompt and verify that no capture starts. Press Start again, approve, and confirm the floating widget and visible recording indicator.
3. Play non-sensitive speech in a YouTube tab and then another Windows app using the selected playback endpoint. Check finalized native captions, pause/resume/stop from the website, and cleanup in the desktop app. Repeat with Marathi and a physical microphone. Do not infer application-specific audio isolation from endpoint capture.
4. Minimize to tray, expand captions from the website, then stop. Sign out or quit the desktop app and confirm the website becomes unavailable within the lease timeout.
5. Switch to Browser Tab Mode. Confirm Chrome's normal sharing prompt and indicator remain. Confirm that switching away from an active browser session asks before stopping it.
6. Test separate browser/desktop users, stale or revoked sessions, invalid CSRF, untrusted Origin, invalid language, duplicate Start, unavailable source, backend restart, and temporary disconnection.

Automated tests use mocked desktop and browser APIs. They do not establish live Windows capture, YouTube background audio, cross-app widget placement, provider translation, or production deployment. No real audio capture or paid provider request was initiated for this integration.
