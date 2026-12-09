# Release evidence checklist

`PASS` means evidence exists. `NOT VERIFIED` is a release blocker, not an assumption of success.

| Gate | Status | Evidence needed or collected |
| --- | --- | --- |
| Production settings reject unsafe origins/cookies/URLs | PASS (automated) | Backend production settings tests. |
| Host and wildcard CORS rejection | PASS (automated) | Phase 28 regression tests. |
| Session, CSRF, ownership, and WebSocket checks | PASS (automated) | Backend suite; repeat on hosted CI. |
| Backend/frontend/desktop regression suites | NOT VERIFIED for release artifact | Local results in Phase 28 report; hosted CI pending. |
| Docker build and Compose health | NOT VERIFIED | Docker unavailable locally; hosted build and staging run required. |
| HTTPS/WSS and secure cookies on public origin | NOT VERIFIED | Inspect deployed browser network and proxy logs. |
| Disposable PostgreSQL migration, backup, restore | NOT VERIFIED | Dedicated DB, revision, backup and restore evidence. |
| Real microphone English→Hindi/Marathi captions and speech | NOT VERIFIED | Real browser/device/provider test. |
| Real browser-tab audio and Google Meet listener | NOT VERIFIED | Explicit capture permission and local playback verification. No broadcast claim. |
| Automatic source detection and glossary in live speech | NOT VERIFIED | Real phrases in both target languages. |
| Hindi/Marathi PDF rendering | NOT VERIFIED | Inspect downloaded PDF with Devanagari text. |
| Provider timeout, rate-limit, and outage recovery | NOT VERIFIED | Staging fault injection without production data. |
| Stop, logout, disconnection, and 10-minute cleanup | NOT VERIFIED | Browser resource and network inspection. |
| Real p50/p95 caption and playback latency | NOT VERIFIED | At least 30 valid phrases per language pair where practical. |
| Current Python/npm vulnerability advisories | NOT VERIFIED | Hosted live dependency audits; local Python advisory API blocked. |
| External penetration/security review | NOT VERIFIED | Reviewed threat model and targeted testing. |

## Manual real-world procedure

Use a disposable account, staging database, Chromium browser, real microphone, and a tab with permitted spoken audio. Verify physical microphone permission denial and grant, actual input level, English→Hindi and English→Marathi captions and audible speech, automatic source detection, browser-tab capture, headphones/feedback suppression, pause/resume/stop, device removal, network loss/recovery, logout, 10-minute repeated phrases, summaries and Q&A accuracy, transcript/report exports, and desktop bridge routing only if separately opted in. Record browser/OS/device, provider mode, phrase count, errors, and measured p50/p95; never substitute mocked results.

**Decision: NOT READY for production** until the unverified release gates are passed with evidence.

## Windows desktop portable release gates (Phase 35)

| Gate | Status | Evidence needed |
| --- | --- | --- |
| Hosted Windows build, dependency audit, extracted smoke test | NOT VERIFIED | Successful manual `Desktop portable build` workflow and reviewed artifact. |
| ZIP checksum, download size, extracted footprint | NOT VERIFIED | Hosted artifact, SHA-256, workflow summary. |
| License notices and unsigned executable review | NOT VERIFIED | Exact wheel licenses reviewed; SmartScreen guidance accepted. |
| Real microphone Hindi and Marathi translation | NOT VERIFIED | Authorized Windows device and provider test. |
| Real WASAPI system audio captions | NOT VERIFIED | Explicit endpoint consent and real playback test. |
| Floating captions, tray, and global hotkeys | NOT VERIFIED | Manual cross-application Windows test. |
| HTTPS/WSS production backend translation | NOT VERIFIED | Deployed backend with valid TLS and account. |
| Device/network interruption and shutdown cleanup | NOT VERIFIED | Manual fault testing with no orphan capture. |
| PostgreSQL migration, backup, and restore | NOT VERIFIED | Disposable staging database evidence. |

Do not publish a GitHub Release or label the desktop app production-ready until these gates are resolved. See [Phase 35 instructions](PHASE_35_WINDOWS_PACKAGING.md).

## Phase 36 release-candidate evidence

| Gate | Status | Evidence |
| --- | --- | --- |
| Local PostgreSQL readiness and Alembic head | PASS | Running Windows service; `/api/health/ready` 200; `alembic current` at `20261121_03 (head)`. |
| Local frontend and unauthenticated API/WS routing | PASS | Vite and proxy 200; `/api/auth/me` 401; unauthenticated WebSocket handshake 403. |
| Selected WDM-KS physical microphone stream | PASS | AB13X and Realtek entries opened and stopped; no speech phrase was present. |
| Selected WASAPI physical microphone stream | FAIL | AB13X and Realtek entries failed `-9996`/`-9997` real-stream probes. |
| Default loopback stream and cleanup | PASS | Selected endpoint opened and stopped cleanly. |
| Local SAPI speech into finalized loopback phrase | FAIL | Input level was present but remained above the VAD threshold, so no silence boundary or phrase occurred. |
| Live Hindi/Marathi translation, captions, speech, and latency | NOT VERIFIED | Zero finalized real phrases reached Groq. |
| Active desktop CPU/RAM, sustained memory, tray/hotkeys | NOT VERIFIED | Only a short offscreen idle sample and read-only detector scans were measured. |
| Hosted Windows package and Linux disposable stack | NOT VERIFIED | Workflows prepared; neither manual hosted workflow has produced passing evidence for this release candidate. |
| React Router production advisory closure (local) | PASS | Locked `react-router-dom` and `react-router` at 7.18.7; `npm audit --omit=dev --audit-level=high` found zero vulnerabilities locally. |
| React Router production advisory closure (hosted CI) | NOT VERIFIED | Await a successful GitHub Actions run on the upgraded lockfile. |
| Private staging HTTPS/WSS and backup restore | NOT VERIFIED | Plan prepared; no staging infrastructure or disposable hosted run yet. |

The full evidence and manual procedure are in [Phase 36 verification](PHASE_36_RELEASE_CANDIDATE_VERIFICATION.md). Release decision remains **NOT READY**.

## Phase 37 final product verification (2026-12-09)

| Gate | Status | Evidence |
| --- | --- | --- |
| Local regression suites, typecheck, build, and dependency checks | PASS locally | Backend 307 passed/2 skipped; frontend 220 passed; desktop 136 passed; typecheck/build, Python compilation, `pip check`, full `npm audit` (0 findings), and installed-backend `pip-audit` passed. |
| Public documentation routing and search | AUTOMATED PASS | Frontend tests cover `/docs`, direct articles, topic cards, keyboard search, theme, and registry-backed language names. |
| Visible Chrome public-page layout review | PASS for sampled layouts | Chrome 158 rendered 24 public route/theme/viewport cases at 360–1920 px without document overflow; six screenshots in `docs/ui-review/phase37/`. This was automated visual inspection. |
| Protected-page layout and human browser interaction | MOCKED layout PASS; real account NOT VERIFIED | 44 Chrome route/theme/viewport cases used a fake account and empty API responses. No overflow; representative screenshots and JSON recorded. Real sign-in, keyboard accessibility, and live session navigation need a human walkthrough. |
| Documentation illustration overlap | FIXED | Light-theme Hindi sample caption was obscured by a floating card; `frontend/src/styles.css` shifts the card left. After-fix Chrome screenshot was checked. |
| Windows native protocol registration | PASS | HKCU `talkbuddy://` handler registered and read back with `pythonw.exe`; this does not prove an interactive GUI launch. |
| Website/helper pairing and floating widget after authorized capture | NOT VERIFIED manually | User was unavailable for the interactive pairing and capture checks. |
| Real microphone/WASAPI translation, sustained session, latency, and active resource use | NOT VERIFIED | No live capture, provider request, or measured phrase in Phase 37. |
| Hosted CI for current uncommitted worktree, Windows package, and disposable Linux stack | NOT VERIFIED | No Phase 37 commit or push; prior committed-HEAD CI success does not cover these changes. |

See [Phase 37 final verification](PHASE_37_FINAL_PRODUCT_VERIFICATION.md) for the worktree review, commit plan, manual procedure, and remaining blockers. Release decision remains **NOT READY**.
