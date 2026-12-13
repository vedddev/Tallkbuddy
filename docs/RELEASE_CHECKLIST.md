# Release evidence checklist

`PASS` means evidence exists. `NOT VERIFIED` is a release blocker, not an assumption of success.

| Gate | Status | Evidence needed or collected |
| --- | --- | --- |
| Production settings reject unsafe origins/cookies/URLs | PASS (automated) | Backend production settings tests. |
| Host and wildcard CORS rejection | PASS (automated) | Phase 28 regression tests. |
| Session, CSRF, ownership, and WebSocket checks | PASS (automated) | Backend suite; repeat on hosted CI. |
| Backend/frontend/desktop regression suites | PASS (automated), NOT VERIFIED on real devices | Phase 37 local: backend 307 passed/2 skipped, frontend 220 passed, desktop 136 passed; hosted CI and packaged Windows tests passed on `e8a6261`. |
| Docker build and Compose health | PASS in disposable hosted CI | [Linux run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653); Docker unavailable locally and private staging unverified. |
| HTTPS/WSS and secure cookies on public origin | NOT VERIFIED | Inspect deployed browser network and proxy logs. |
| Disposable PostgreSQL migration, backup, restore | PASS in hosted disposable stack | [Linux run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653): `20261121_03 (head)`; `pg_dump`, restore to separate DB, revision and user-count checks, restored Alembic check. Production recovery remains unverified. |
| Real microphone English→Hindi/Marathi captions and speech | NOT VERIFIED | Real browser/device/provider test. |
| Real browser-tab audio and Google Meet listener | NOT VERIFIED | Explicit capture permission and local playback verification. No broadcast claim. |
| Automatic source detection and glossary in live speech | NOT VERIFIED | Real phrases in both target languages. |
| Hindi/Marathi PDF rendering | NOT VERIFIED | Inspect downloaded PDF with Devanagari text. |
| Provider timeout, rate-limit, and outage recovery | NOT VERIFIED | Staging fault injection without production data. |
| Stop, logout, disconnection, and 10-minute cleanup | NOT VERIFIED | Browser resource and network inspection. |
| Real p50/p95 caption and playback latency | NOT VERIFIED | At least 30 valid phrases per language pair where practical. |
| Current Python/npm vulnerability advisories | PASS for tested lockfiles, review again at release | Local full npm audit 0; final hosted Windows strict pip-audit no known vulnerabilities after pinning pytest 9.2.0; hosted Linux frontend audit 0. This does not guarantee future advisory status. |
| External penetration/security review | NOT VERIFIED | Reviewed threat model and targeted testing. |

## Manual real-world procedure

Use a disposable account, staging database, Chromium browser, real microphone, and a tab with permitted spoken audio. Verify physical microphone permission denial and grant, actual input level, English→Hindi and English→Marathi captions and audible speech, automatic source detection, browser-tab capture, headphones/feedback suppression, pause/resume/stop, device removal, network loss/recovery, logout, 10-minute repeated phrases, summaries and Q&A accuracy, transcript/report exports, and desktop bridge routing only if separately opted in. Record browser/OS/device, provider mode, phrase count, errors, and measured p50/p95; never substitute mocked results.

**Decision: NOT READY for production** until the unverified release gates are passed with evidence.

Phase 38I adds a private-beta check for factual caption fidelity (names, numbers, dates, code-switching), plain-text captions, per-stage diagnostics, and the non-sensitive [feedback template](PHASE_38I_BETA_FEEDBACK_TEMPLATE.md). Those live checks remain **NOT VERIFIED**; deterministic tests do not establish provider accuracy or real-device latency. See [Phase 38I report](PHASE_38I_FINAL_PRODUCT_POLISH.md).

## Windows desktop portable release gates (Phase 35)

| Gate | Status | Evidence needed |
| --- | --- | --- |
| Hosted Windows build, dependency audit, extracted smoke test | PASS (automated); interactive launch NOT VERIFIED | [Manual run 48470726786](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786): 136 tests, strict pip-audit, PyInstaller, packaged/extracted smoke, artifact upload passed. |
| ZIP checksum, download size, extracted footprint | PASS (hosted measurements) | Portable ZIP SHA-256 `53df42d178a501cff0448e253911b1143a0b0337f04bf9c9e560d7c67c5cfa4e`; 60,320,824 bytes (57.53 MiB) ZIP; 144,745,384 bytes (138.04 MiB) extracted. [Artifact 16366260256](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786/artifacts/16366260256); not downloaded locally. |
| License notices and unsigned executable review | NOT VERIFIED | Exact wheel licenses reviewed; SmartScreen guidance accepted. |
| Real microphone Hindi and Marathi translation | NOT VERIFIED | Authorized Windows device and provider test. |
| Real WASAPI system audio captions | NOT VERIFIED | Explicit endpoint consent and real playback test. |
| Floating captions, tray, and global hotkeys | NOT VERIFIED | Manual cross-application Windows test. |
| HTTPS/WSS production backend translation | NOT VERIFIED | Deployed backend with valid TLS and account. |
| Device/network interruption and shutdown cleanup | NOT VERIFIED | Manual fault testing with no orphan capture. |
| PostgreSQL migration, backup, and restore | PASS in disposable hosted stack; production NOT VERIFIED | [Linux run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653), separate restore database and consistency checks. |

Do not publish a GitHub Release or label the desktop app production-ready until these gates are resolved. See [Phase 35 instructions](PHASE_35_WINDOWS_PACKAGING.md).

## Phase 39 Windows private beta

The current [Phase 39 evidence matrix](PHASE_39_PRIVATE_BETA_READINESS.md) is authoritative for the Windows private beta decision. Local code checks passed after decoupling protocol URL validation from the audio/WebSocket import path, including 20 independent Qt handoff runs. [Hosted CI #84](https://github.com/vedddev/Tallkbuddy/actions/runs/49114298878) and [portable build #12](https://github.com/vedddev/Tallkbuddy/actions/runs/49114405134) passed on code revision `3d96444`. [Artifact 16676785852](https://github.com/vedddev/Tallkbuddy/actions/runs/49114405134/artifacts/16676785852) contains the inner portable ZIP with SHA-256 `6df92d135017ec21e1ab7c4f567e4ddd3c3f14254d276e8060dc984ee800ce5a`. Physical microphone/WASAPI translation, hosted pairing, floating widget operation, network and logout recovery, 30 real phrases, and a sustained 30-minute session remain **NOT VERIFIED**. **Decision: NOT READY** until those real-device gates pass; do not publish a portable release.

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
| Hosted Windows package and Linux disposable stack | PASS for later Phase 37 submission | Historical Phase 36 status superseded by [Windows run 48470726786](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786) and [Linux run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653). |
| React Router production advisory closure (local) | PASS | Locked `react-router-dom` and `react-router` at 7.18.7; `npm audit --omit=dev --audit-level=high` found zero vulnerabilities locally. |
| React Router production advisory closure (hosted CI) | PASS for tested lockfile | Hosted CI on `e8a6261` passed; Linux frontend Docker npm audit found zero vulnerabilities. |
| Private staging HTTPS/WSS and backup restore | NOT VERIFIED in private staging | Disposable hosted database restore passed later in Phase 37; no private staging infrastructure or HTTPS/WSS test. |

The full evidence and manual procedure are in [Phase 36 verification](PHASE_36_RELEASE_CANDIDATE_VERIFICATION.md). Release decision remains **NOT READY**.

## Phase 37 final product verification (updated 2026-12-10)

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
| Hosted CI for validated code HEAD | PASS | Push [run 48470702075](https://github.com/vedddev/Tallkbuddy/actions/runs/48470702075) and PR [run 48470708761](https://github.com/vedddev/Tallkbuddy/actions/runs/48470708761) passed on `e8a6261`. Draft PR #5 remains unmerged. |
| Hosted Windows portable package | PASS automated; real use NOT VERIFIED | [Run 48470726786](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786): patched pytest audit, 136 tests, build, packaged/extracted smoke, ZIP/checksum/size. |
| Hosted Linux stack and disposable database recovery | PASS for test environment | [Run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653): 61 mocked WS tests, frontend/API/proxy/auth checks, migration, backup and separate restore. |

See [Phase 37 final verification](PHASE_37_FINAL_PRODUCT_VERIFICATION.md) for the submission review, hosted evidence, manual procedure, and remaining blockers. Release decision remains **NOT READY**.
