# Phase 23 — Advanced diagnostics and observability

## Scope and architecture

The existing backend `OperationalMetrics` now keeps fixed-name process counters, cumulative histogram buckets, and a per-operation rolling window of at most `DIAGNOSTICS_MAX_SAMPLES` entries. The window defaults to five minutes and 100 samples. It is protected by a lock and uses monotonic time. No metric has user IDs, speech, transcripts, device IDs, or arbitrary labels. A process restart clears it; multiple workers have separate views. There is no distributed aggregation or billing estimate.

The existing Live Meeting and Microphone Diagnostics panel remains session-only. It keeps at most 30 phrase timing records in memory. AudioWorklet messages carry a queue-depth number along with the existing dropped-sample counters. The main thread emits aggregated audio block and VAD transition counts at most once per second. There is no raw audio in diagnostics.

## Files changed

- Backend: `.env.example`, `app/core/{config,observability}.py`, `app/main.py`, `app/api/{health,diagnostics,meetings}.py`, `app/ai/{service,tts}.py`, `app/meetings/service.py`, `app/ws/translate.py`, `tests/{test_advanced_diagnostics,test_meetings,test_tts}.py`.
- Frontend: `src/lib/{audio,diagnosticReport,latency,meetingAudio,socket}.ts`, `src/components/{LatencyDiagnostics,MeetingIntelligence,MeetingInterpreter}.tsx`, `src/test/{advancedDiagnostics,meetingInterpreter}.test.tsx`.
- Documentation: `docs/PHASE_23_ADVANCED_DIAGNOSTICS.md`.

## Definitions and clock boundaries

| Measurement | Boundary | Scope |
|---|---|---|
| Capture duration | Encoded phrase length / browser audio sample rate | Browser estimate |
| Audio queue wait | WAV encoding finish to WebSocket send | Browser monotonic |
| Speech end to caption | VAD estimated speech end to final result received | Browser monotonic |
| Speech end to playback | VAD estimated speech end to browser playback start event | Browser monotonic; unavailable without start event |
| First interim caption | VAD estimated speech onset to first matching interim reply | Browser monotonic; unavailable when interim is off |
| WebSocket round trip | Phrase submission to result received | Browser monotonic; includes backend processing |
| STT, translation, Azure TTS | Provider call start to completion | Server monotonic, reported in existing protocol |
| Browser preparation and playback queue wait | Speech queue's existing timing events | Browser monotonic |
| Meeting summary and Q&A | API handler start to result/error | Server monotonic |

Browser and server monotonic timestamps are never subtracted from each other. A transport-only network latency or WebSocket heartbeat RTT cannot be isolated by the current protocol, so it is unavailable. P95/P99 are unavailable for fewer than two samples. No value is substituted with zero. The rolling browser chart uses measured speech-end-to-caption values; an absent measurement is shown only as a small baseline mark.

## Backend metrics and access

- HTTP requests, successes, errors and durations; WebSocket connections, active connections, errors, idle timeouts, queue overflows.
- STT, translation, TTS and meeting intelligence request/success/failure counts and durations. Meeting transcript phrase/chunk counts and validation/cancellation counts.
- Provider timeout and rate-limit categories, including safe Azure TTS error categories. Groq input/output token totals only when returned by the SDK. Submitted WAV duration is read from its header; other formats are unavailable. Provider-reported STT audio duration is tracked separately when returned. TTS character count is the validated text length.
- A separate meeting intelligence semaphore (default two requests) bounds long reports before they enter the shared provider semaphore. Busy requests receive a controlled 503.
- Existing `GET /api/health` and `/api/health/db` remain. `GET /api/health/live` is an alias for liveness. `GET /api/health/ready` and `/api/health/db` run a bounded `SELECT 1` with a generic 503 on failure. Health checks never call paid providers.
- `GET /api/diagnostics/session` requires an authenticated cookie and returns only safe session-level availability. It deliberately does **not** return process metrics as if they belonged to that user.
- `GET /api/diagnostics/system` requires authentication **and** `DIAGNOSTICS_SYSTEM_ENABLED=true` in a non-production environment. Production startup rejects that setting. It returns process aggregates and provider **configured/unverified**, **disabled**, or **unavailable** states; configured is never described as healthy. `/api/metrics` remains absent.

The existing JSON log formatter emits UTC timestamp, level, component, logger, event, request ID and WebSocket/chunk correlation where available. Secret, bearer token, email and database-URL patterns are redacted. Application call sites must continue logging fixed event names and safe categories only; raw transcript, audio, provider bodies, headers and device identifiers must never be logged. Logs and metrics do not provide a durable audit trail.

## Browser dashboard and export

Open the **Diagnostics** disclosure on `/meeting` or `/microphone`. It shows source type, input sample rate, worklet queue utilization, VAD speech starts/ends, drops, connection duration and reconnect counts, fixed-category recent errors, provider fallback, meeting intelligence request counts and recent latency statistics. The panel does not poll the backend. It updates from existing session events, and its rolling data is bounded.

Choose **Preview diagnostic report** before downloading JSON or TXT. The report is generated locally from a fixed allowlist: frontend package version, generation time, browser API capability flags, source type, session duration, numeric latency/audio/WebSocket/playback counters, and sanitized error counts. It excludes account identity, device IDs, audio, captions, questions, reports, cookies and secrets. No upload occurs. `Reset` clears session diagnostics. The existing numeric CSV timing download remains available.

## Configuration

Add these to `backend/.env` only when needed; `backend/.env.example` contains safe defaults:

```env
DIAGNOSTICS_ENABLED=true
DIAGNOSTICS_SYSTEM_ENABLED=false
DIAGNOSTICS_SAMPLE_WINDOW_SECONDS=300
DIAGNOSTICS_MAX_SAMPLES=100
HEALTH_CHECK_TIMEOUT_SECONDS=10
MEETING_MAX_CONCURRENT_REQUESTS=2
```

Azure TTS remains disabled unless explicitly configured. WebSocket reconnect behavior remains bounded to three attempts with exponential delay and jitter. Stop, unmount, authentication failure and permission loss prevent reconnect. In-flight phrases are never replayed; a phrase submitted before a disconnect may have been processed, so exactly-once delivery is not claimed. No new WebSocket message or database migration was added.

## Manual verification

1. Run backend and frontend locally, sign in, then open `/microphone` and `/meeting` separately. Grant permissions only after pressing Start or Share.
2. Verify captured source, sample rate, input activity, speech events, final caption timing, and playback timing. Repeat with Hindi and Marathi. Confirm unavailable stages show **Unavailable**.
3. Open the report preview. Search it for spoken phrases, email, device IDs and cookies; none should appear. Download JSON/TXT and inspect locally.
4. Interrupt the network, wait for bounded reconnect, then Stop. Confirm no capture restart, stale playback or duplicate caption. Check queue/drop counts if the browser falls behind.
5. Disable Azure and any matching browser voice, then verify captions remain and playback latency stays unavailable.
6. Verify `/api/health/live` without credentials, `/api/health/ready` with a dedicated test DB, and diagnostics routes with and without authentication. Do not enable system diagnostics on a public development server.

## Limitations and release status

This phase adds low-cost integer worklet fields, at-most-once-per-second audio diagnostics callbacks, and bounded process windows. Actual CPU/memory overhead and real-device latency have **not** been benchmarked. Browser TTS start events and provider usage metadata are optional; absent data remains unavailable. There is no browser WebSocket ping API in this transport, so heartbeat RTT is not reported. Aggregate counters are process-local and cannot be interpreted as application-wide in a multi-worker deployment. No live browser, provider, or production-load verification is claimed here.

## Automated verification (local Windows environment)

- Backend: `286 passed, 2 skipped`; one existing Starlette TestClient/httpx deprecation warning. Tests used mocked providers; no paid request was made.
- Frontend: `143 passed`; TypeScript typecheck and Vite production build passed.
- Desktop bridge: `51 passed` using its own `.venv`.
- Python `compileall` and `git diff --check` passed. No migration was added, so Alembic checks are unchanged.

Real microphone, browser-tab, live provider, latency, and production-load measurements: **NOT VERIFIED**. The 30-sample browser window and 100-sample backend default bound memory use, but actual performance overhead has not been measured on physical devices.
