# Phase 38I — Final product polish

## Scope and evidence

This change is on `feature/phase38-staging`. The operator reports that Render is running, migration `20261211_04` was applied, and hosted Hindi-to-English translation and automatic language detection were demonstrated. This phase did not independently replay those live checks or make billable provider requests. Azure remains disabled.

## Changes

- Translation guidance now explicitly preserves numbers, dates, units, names, facts, and code-switched words; it asks the model for plain text with no added context. A narrow postprocessor removes whole-response bold, inline-code, or code-fence wrappers from translated captions. It leaves internal Markdown-looking terms untouched, including `__init__`. This is presentation cleanup, not a factual accuracy validator. Mocked Hindi, Marathi, English, and mixed-language tests confirm source payload and deterministic output handling. Live accuracy still needs review against actual speech and a human reference translation.
- The existing browser diagnostics now show per-stage sample counts, median and p95 for estimated speech end to send, audio queue, WebSocket round trip, STT, translation, and playback queue. Measurements remain in a bounded 30-phrase window. Existing local JSON/TXT export and CSV timings exclude speech, identity, credentials, and raw audio; a preview is required before JSON/TXT download. Browser/server monotonic clocks are not subtracted across machines. No latency threshold changed.
- Existing caption panels already autoscroll while the reader is at the bottom and retain scroll position when the reader scrolls up. Original and translated results share final phrase IDs and order, and unavailable browser voices leave captions visible. These paths were preserved rather than creating another renderer or voice fallback.
- The paired Windows helper still polls `/api/desktop/next` every two seconds for command responsiveness. Because `/next` renews the 15-second relay lease, redundant status heartbeats are reduced to changes or a ten-second safety interval. Registration, session expiry, revocation, stop, and backend restart behavior remain in place. This reduces idle HTTP requests from roughly two per poll to one per poll plus periodic heartbeats; actual Render Free usage was not measured. Polling may still keep a free service awake.
- Help Center now explains browser tab versus native capture. [Private beta feedback template](PHASE_38I_BETA_FEEDBACK_TEMPLATE.md) offers a non-sensitive report format without adding a public submission endpoint.

## Files changed

`backend/app/ai/service.py`, `backend/tests/test_ai.py`, `desktop_companion/web_control.py`, `desktop_companion/tests/test_web_control.py`, `frontend/src/components/LatencyDiagnostics.tsx`, `frontend/src/lib/latency.ts`, `frontend/src/pages/HelpPage.tsx`, `frontend/src/test/advancedDiagnostics.test.tsx`, this report, the feedback template, and `docs/RELEASE_CHECKLIST.md`.

## Automated verification

- Backend full suite: **329 passed, 2 skipped**. Focused AI tests after the last formatting change: **68 passed**.
- Frontend full suite: **230 passed** with two workers. TypeScript check and production build passed.
- Desktop and bridge: **146 passed**.
- Python compilation and backend/desktop `pip check` passed.
- Local full npm audit: **0 vulnerabilities**. Local backend pip-audit: **no known vulnerabilities**.
- `git diff --check` passed.

The first pushed code revision, `98943a84bd8c8fcb6feb54398170ed2fad34cc66`, passed [push CI run 48768608813](https://github.com/vedddev/Tallkbuddy/actions/runs/48768608813) and [pull request CI run 48768613087](https://github.com/vedddev/Tallkbuddy/actions/runs/48768613087). Each run completed backend, frontend, desktop regression, and Docker build jobs successfully. The final documentation commit requires its own hosted check.

Automated tests use mocked provider and audio data. They cannot prove translation fidelity, actual voice playback, system audio capture, or hosted performance.

## Private beta release checks

1. Use a dedicated test account and non-sensitive material. Confirm browser tab and native Windows modes separately; only the native helper can capture Windows endpoint audio without Chrome tab sharing. Native system audio remains captions only. Never claim app-specific audio isolation.
2. With explicit consent, speak English, Hindi, Marathi, and code-switched phrases containing names, numbers, dates, and acronyms. Compare original and translated captions against what was actually spoken. Record additions, omissions, wrong numbers/dates, and any Markdown wrappers as failures.
3. Inspect captions at mobile and desktop widths in dark and light themes. Scroll up during live captions, then return to the bottom; check phrase order and alignment. Verify unavailable voices show captions without a false playback-success state.
4. Export a privacy-safe diagnostics report. For at least 30 completed phrases where practical, record sample count, median, p95, failure count, STT/translation/VAD/queue/playback stages, browser/OS, and network. No representative latency result exists for this phase.
5. Check native pairing, logout/session expiry, Render restart, provider timeout/429, Pause/Resume/Stop, 15–30-minute memory growth, and whether helper polling affects Render Free instance hours. Measure HTTP requests and CPU/RAM rather than inferring capacity from tests.
6. Ask testers to use the private feedback template. Review any diagnostic file before sharing; never attach private transcripts, cookies, pairing codes, device IDs, or credentials.

## Remaining blockers

Real Windows microphone/WASAPI and browser audio, voice availability, live Hindi/Marathi/English accuracy, long-session stability, 30-phrase latency, Render resource use, and hosted CI are **NOT VERIFIED** by this phase. A narrow Markdown wrapper cleanup cannot guarantee that an LLM preserves every fact. Production release decision remains **NOT READY** pending the release checklist.
