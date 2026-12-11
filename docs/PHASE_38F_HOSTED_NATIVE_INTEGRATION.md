# Phase 38F — Hosted native desktop integration

## Deployment and evidence

The operator reports that `https://tallkbuddy.vercel.app` serves the frontend, `https://tallkbuddy.onrender.com` serves the backend, and Neon supplies PostgreSQL. The operator has demonstrated hosted registration, login, browser capture, WebSocket connectivity, and English-to-Japanese translation. This work has **not** independently verified native Windows audio or pairing on those hosts. Azure TTS remains disabled.

## Implementation

- The Vercel page uses same-origin `/api/*` for browser authentication and CSRF. Its native protocol launch now points at the configured direct HTTPS `VITE_WS_ORIGIN` backend, so desktop control HTTP and WSS do not depend on Vercel's HTTP-only proxy. Development uses the Vite proxy's `VITE_BACKEND_URL` target (default loopback), not Vite's page origin. The launch URL contains only the validated backend origin; the pairing code remains on the website.
- Production backend relay endpoints accept the exact configured `BACKEND_ORIGIN` as the native client's Origin. Browser authorization and command issuance still require the public website Origin, authenticated session, and CSRF. The translation socket accepts the backend Origin only with a desktop session cookie; browser ticket connections still use the public website Origin. Trusted Hosts and session validation remain in force.
- Pairing codes remain short-lived, single-use, and bound to the issuing browser session. Redemption creates a separate in-memory desktop session only if that browser session is active. Desktop logout revokes its own session. Website logout blocks unredeemed codes; it does not automatically revoke a previously issued separate desktop session. This independent-session behavior requires a product/security decision before claiming cross-device logout.
- The desktop control worker restores its process-local relay lease after a backend restart loses it. It discards any pending command acknowledgement and never replays a Start command. Registration makes at most three attempts with cancellation-aware backoff. Authentication failures stop recovery. An interrupted translation socket does not replay ambiguous audio or silently restart capture.
- System audio remains captions only to avoid endpoint loopback feedback. Browser voices apply to Browser Tab Mode; the native helper cannot use browser speech synthesis. Optional server speech may support native microphone playback. Without it, translated captions remain available and a warning is shown.

## Latency and resource limits

The desktop phrase segmenter caps continuous phrases at 10 seconds and emits complete 16 kHz mono PCM WAV. The capture queue is bounded to three completed phrases; translation requests are sequential. Existing desktop response fields report local WebSocket round trip and server STT, translation, and optional TTS durations. Those clocks are not subtracted across machines. The reported **7.18-second speech-end-to-playback** value is an operator observation, not a benchmark from this change. No stage breakdown or sample count was supplied, so its dominant cause remains unknown. Potential contributors include VAD end silence, queue wait, cold start, STT, translation, TTS, and playback queueing; measure each before attributing cause.

## Hosted Windows verification checklist

1. On the staging branch, build a portable Windows package using the manual `desktop-build.yml` workflow. Check its checksum and license notices. No backend credentials or `.env` should be packaged.
2. Configure the backend with the exact `PUBLIC_ORIGIN=https://tallkbuddy.vercel.app` and `BACKEND_ORIGIN=https://tallkbuddy.onrender.com`; use one worker and one instance. Confirm the frontend build has `VITE_WS_ORIGIN=https://tallkbuddy.onrender.com` and no `VITE_API_BASE_URL`.
3. Register the reviewed helper protocol, open `/meeting` on the Vercel site, generate a code, copy it, and launch the helper. Confirm the helper uses the Render HTTPS origin, then paste the code. Verify the site reports Connected only after relay authentication. Retry an already-used code and an expired code; both must fail.
4. Start native microphone capture only after its consent prompt. Speak non-sensitive English phrases targeting Hindi, Marathi, and English. Check measured input activity, original/final translated captions, pause, resume, Stop, tray state, widget visibility, and keyboard shortcuts.
5. Start system capture only after its scope and consent prompt. Play non-sensitive YouTube audio and confirm captions over another application. The same endpoint may include Google Meet or other app audio; this is endpoint loopback, not per-app isolation. Keep system translated playback disabled.
6. During idle capture, restart the backend and confirm website control either restores its lease or reports a clear disconnection. Check no duplicate capture or translation. Repeat with a temporary network interruption. Re-pair if the desktop session itself expires.
7. Sign out of the desktop, then verify the relay disconnects and capture stops. Sign out of the website with an unused code and verify redemption fails. Check that no raw audio, transcript, cookie, or code appears in logs or protocol URLs.
8. For at least 30 non-sensitive phrases per target where practical, record speech-end-to-caption, speech-end-to-audible-playback when supported, VAD finalization, queue wait, WebSocket round trip, server STT/translation/TTS, failures, CPU and RAM. Report sample count, median, p95, and maximum from actual measurements only.

## Automated and read-only verification

- Backend: **322 passed, 2 skipped**. Focused production Origin, authorization, and relay tests: **29 passed**.
- Frontend: **229 passed** after the development-origin test addition. TypeScript and production build passed. Production npm audit (`--omit=dev --audit-level=high`) found **0 vulnerabilities**.
- Desktop and bridge: **145 passed** sequentially after native timing instrumentation. One earlier parallel run timed out in an existing Qt subprocess handoff test while backend, frontend, and build checks competed for resources. That test passed alone (**1 passed**) and the entire desktop suite passed when run without competing jobs. This does not establish hosted Windows stability.
- Read-only deployed checks on 11 December 2026: Render `/api/health/live` **200**, Vercel `/` **200**, Vercel `/api/health/live` **200**, and unauthenticated Render `/api/desktop/status` **401**. These checked the pre-push deployed revision and did not authenticate or invoke AI providers.
- The desktop window now displays the last phrase's measured capture, finalization, queue wait, WebSocket round trip, server STT/translation/TTS, speech-end-to-caption, and speech-end-to-playback durations. Pure synthetic timing tests verify arithmetic only; no live latency benchmark was collected. One-way network transport is unavailable without clock synchronization.
- `git diff --check` passed. No local Docker or WSL was used.

## Verification status and blockers

Real microphone, WASAPI, floating widget, hotkeys, website-to-helper pairing, backend restart, logout behavior, and latency stage breakdown are **NOT VERIFIED** in this environment. No paid provider requests or recording were started for this phase. A hosted Windows package build and interactive Windows check remain release blockers. The separate desktop session's behavior after website logout also needs an explicit policy decision.
