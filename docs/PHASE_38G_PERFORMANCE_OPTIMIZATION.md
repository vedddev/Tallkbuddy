# Phase 38G — Performance and reliability investigation

## Decision and scope

No real 30-phrase hosted benchmark or physical Windows capture was available during this change. The earlier 7.18-second speech-end-to-playback value is an operator observation with no per-stage sample data. It cannot identify a bottleneck or establish a before/after improvement. The under-2-second speech-end-to-caption figure remains a target, not a result.

The existing browser diagnostics distinguish VAD finalization, capture/encoding, audio queue wait, WebSocket round trip, server STT/translation/TTS, playback queue wait, and speech-end-to-caption/playback. The native desktop displays the corresponding last-phrase values. Frontend and backend monotonic timestamps are never subtracted across machines. One-way network time is unavailable without synchronized clocks.

## Measurements available now

A deterministic local synthetic check on this Windows development machine used 100 runs of 2 seconds of 48 kHz mono speech amplitude and a following silence. WAV encoding to 16 kHz PCM measured median **2.527 ms**, p95 **2.943 ms**, maximum **124.587 ms** of local wall time. VAD plus encoding measured median **7.344 ms**, p95 **8.114 ms**, maximum **109.227 ms**. The configured silence boundary was reached after **700 ms** of synthetic silence. These are CPU-path microbenchmarks; they do not measure real audio, network, Groq, browser voice playback, or end-to-end latency. The large maxima show that a local scheduler outlier is possible. No before/after performance claim is made.

## Pipeline review

- Browser AudioWorklet buffers at most eight short blocks, VAD caps a phrase at 10 seconds, the WebSocket phrase queue is bounded to four, and browser playback is bounded to eight items. Desktop capture has a bounded block queue and a three-phrase translation queue. Drops are counted. No queue growth was observed in unit tests; sustained real-session memory growth remains unverified.
- Both capture paths skip resampling when the input is already 16 kHz. The desktop uses a measured 700 ms trailing silence, 120 ms onset, 250 ms pre-roll, and a 10-second maximum phrase. Lowering silence without real speech-boundary and accuracy evidence could cut off final words. No threshold was changed.
- STT must finish before the translation LLM can receive recognized text. Speculative same-phrase pipelining would create extra provider requests and ambiguous caption ordering. Existing sequential final-phrase processing and bounded backpressure remain in place. The same-source-and-target case already skips the translation request when detection is reliable.
- The translation prompt protects system instructions from transcript and glossary content. `max_completion_tokens` is a ceiling, not measured token use. Without hosted token and quality measurements, reducing that ceiling or rewriting prompts risks truncation or terminology regressions. No prompt or provider quota behavior was changed.
- Provider 429 and timeout paths already return controlled errors and count failures; the clients do not replay ambiguous audio. Their recovery is bounded. Long-running hosted sessions and Render Free memory fit still require actual checks.
- A paired idle native helper polls the Render relay every two seconds. [Render's Free plan documentation](https://render.com/docs/free) says inbound traffic prevents the 15-minute spin-down and a running service consumes workspace instance hours. This polling may keep the service awake; monitor the dashboard's actual usage. No paid upgrade or background keep-alive was added, and Free-tier capacity is not claimed from local tests.
- Native system audio remains captions only to avoid endpoint loopback feedback. Azure stays disabled. Browser speech synthesis remains a compatible-voice fallback in browser mode, and captions remain available if no voice exists.

## Linked native session revocation

Newly paired desktop sessions now record `parent_session_id` pointing at the browser session that issued the one-time code. A child cannot outlive its parent, and every authenticated lookup requires the parent to remain active, unrevoked, owned by the same user, and unexpired. Desktop child sessions cannot issue pairing codes, so nested chains cannot bypass parent revocation. Exchanging a code locks the browser session row while creating the child, so a concurrent logout cannot leave a new unlinked child. Website logout revokes the parent; desktop HTTP control then fails authentication, and active desktop WebSockets reject the next message with close code 1008. The helper treats authentication loss as a stop and sign-out signal and never restarts capture automatically. CSRF, exact Origin, TLS, and single-use code checks are unchanged.

Migration `20261211_04` adds a nullable, indexed self-referencing foreign key to `user_sessions`. Run it on the private staging database **before** deploying the new backend code. It does not rewrite or delete existing session rows. Sessions created before the migration have no parent link and cannot be retroactively associated with a browser session; they expire under the existing policy. If immediate universal revocation is required, an operator must plan a one-time all-session sign-out during a maintenance window. This was not performed here.

## Hosted and physical verification plan

1. Apply `python -m alembic upgrade head` to the approved private staging Neon database, then check `python -m alembic current`. Back up the database first. No migration was applied to the active database during this work.
2. Deploy the reviewed staging branch only through the approved deployment process. Verify Vercel same-origin login/CSRF and direct Render WSS with exact Origin. Pair the Windows helper with a new code; verify wrong, expired, reused, and revoked-browser codes fail.
3. After pairing, start non-sensitive microphone and WASAPI capture with explicit consent. Check the floating widget, final captions, pause, resume, Stop, logout, browser session expiry, and temporary network loss. Website logout must stop native capture and invalidate native control.
4. Collect at least 30 valid phrases per chosen language pair. Export or record browser diagnostics and native last-phrase timings. Calculate median, p95, maximum, failure count/rate, and stage breakdown. Separately measure idle and active CPU/RAM over a sustained session, including the Render Free process and Windows helper. Compare against a baseline captured under the same devices, provider model, phrases, and network conditions.
5. Test continuous speech, a 15–30-minute session, provider 429/timeout, Render restart, and no duplicate caption/audio replay. Record any data loss and the number of dropped phrases. Do not treat synthetic or mocked tests as this evidence.

## Verification status

- Local backend: **325 passed, 2 skipped**. The focused linked-session, WebSocket, and desktop control checks passed. Offline PostgreSQL Alembic SQL rendered the new foreign key and index; the migration schema test passed. No migration was applied to Neon.
- Local frontend: **229 passed** with the existing two-worker configuration; TypeScript typecheck and Vite production build passed.
- Local desktop and bridge: **145 passed**. Python compilation and `git diff --check` passed. Backend and desktop `pip check` reported no broken requirements. Local `npm audit` and production-only `npm audit --omit=dev --audit-level=high` both found **0 vulnerabilities**. Backend `pip-audit` found **no known vulnerabilities**. The desktop virtual environment lacks pip-audit. Two attempts to audit its pinned requirements with the backend tool remained stalled in package/advisory resolution and were stopped without a result; a hosted Windows package audit is still required for this revision. The earlier Phase 38F package audit passed on unchanged pinned dependencies, but that is not evidence for this revision.
- Live hosted pairing, real microphone/WASAPI capture, 30-phrase latency, CPU/RAM, before/after comparison, hosted migration, and live session revocation are **NOT VERIFIED**. The user could not perform interactive checks during this phase. No real audio or paid provider request was initiated by this phase. Release readiness remains **NOT READY** pending those checks.
