# Phase 36: end-to-end verification and release-candidate evidence

Status on 2026-12-03: **NOT READY**. This document records observed results and prepared checks separately. No commit, push, hosted build, staging deployment, production deployment, or public release has been performed for Phase 36.

## Repository and change review

- Current branch: `feature/phase20-glossary`, local HEAD `e201e90` (`phase 33`). The configured remote is `vedddev/Tallkbuddy`. The GitHub repository returned **zero open pull requests** at review time.
- Phase 34 and Phase 35 files were already uncommitted and remain preserved. Phase 36 adds only release validation, CI reliability, and a narrow post-login return-path security guard.
- A read-only scan of 303 tracked and untracked source files found no credential-shaped secrets or committed binary/database artifacts. The only environment templates found were `backend/.env.example` and `frontend/.env.example`. This pattern scan cannot prove absence of all secrets; inspect the staged diff before any commit. The real `backend/.env` remains ignored and was not printed or modified.
- Proposed commits, subject to explicit approval: (1) Phase 34 activity detection and its tests/documentation, (2) Phase 35 packaging/auth resource fixes and Windows workflow, (3) Phase 36 smoke workflow, safe return-path hardening, CI worker setting and release evidence. Stage shared files by hunk where needed. No commit or push has been made.

## Local startup and database evidence

The existing PostgreSQL Windows service `postgresql-x64-18` was **running**. The backend used development configuration; database and Groq values were configured, Azure TTS was disabled. Values were never printed. `python -m alembic current` connected to PostgreSQL and returned `20261121_03 (head)`; no migration was applied. Local FastAPI returned HTTP **200** for `/api/health`, `/api/health/ready`, and `/api/health/db`. Vite returned **200** for `/`, `/microphone`, and proxied `/api/health`. Unauthenticated `/api/auth/me` returned **401**; unauthenticated `/ws/translate` was rejected at HTTP **403**. These checks do not prove successful account login or translation.
The short-lived backend and frontend processes were stopped after these checks; restart them using the commands below for an interactive test.

Exact PowerShell startup commands, from separate terminals:

```powershell
Get-Service postgresql-x64-18
# If stopped, start the existing service from an elevated terminal:
Start-Service postgresql-x64-18

cd F:\talkbuddy\backend
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --ws websockets --ws-max-size 1048576 --ws-max-queue 4

cd F:\talkbuddy\frontend
npm.cmd run dev

cd F:\talkbuddy
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

Check `http://127.0.0.1:8000/api/health`, `/api/health/ready`, and `http://127.0.0.1:5173/`. Use the existing private `backend/.env`; do not paste its values into logs or commands. Do not run `alembic upgrade` against the existing database without reviewing the migration first.

## Real Windows device checks

The user authorized bounded non-sensitive recording and potential provider calls. No paid provider request was made because the unattended captures produced no finalized speech phrase and no account credentials were supplied. Device indices below were **observed at test time only** and must be re-enumerated before each manual run.

| Check | Status | Evidence |
| --- | --- | --- |
| AB13X and Realtek microphone enumeration | PASS | Physical input entries appeared under MME, DirectSound, WASAPI, and WDM-KS. Enumeration alone does not prove capture. |
| Selected WASAPI microphone opening | FAIL | Both WASAPI physical entries failed real-stream probes with PortAudio `-9996`/`-9997`. |
| Selected WDM-KS microphone opening | PASS | AB13X index 31 and Realtek microphone-array index 30 opened and released for bounded five-second captures. |
| Microphone speech and VAD phrase | NOT VERIFIED | No one spoke during the bounded captures; AB13X level stayed 0.000 and Realtek near 0.001; zero phrases, zero dropped frames. |
| Default WASAPI loopback opening and cleanup | PASS | Selected default endpoint opened, then its worker stopped cleanly without saving audio. |
| Local system-audio phrase finalization | FAIL | Windows SAPI playback exited successfully; loopback saw up to 0.576 input level, but 168 of 169 blocks exceeded the speech threshold, including the final 30 blocks. No silence boundary or finalized phrase occurred. The source of persistent endpoint audio is unknown. No VAD threshold was changed. |
| YouTube speech, Hindi/Marathi captions, floating captions, TTS | NOT VERIFIED | No interactive browser/desktop control or finalized provider phrase was available. |
| Tray, hotkeys, pause/resume, emergency stop, suggestions, device/network faults | NOT VERIFIED | Requires direct GUI and real-session observation. |
| Logout during pending authentication | PASS (automated only) | Phase 35 race test covers in-memory cancellation; no real GUI/backend pending-login test. |

For manual confirmation, open TalkBuddy Desktop, sign in using an existing account, select the **current** WDM-KS physical microphone entry, and speak: “Hello everyone, welcome to our meeting.” with Hindi selected; then “Today we are testing our real-time translation application.” with Marathi selected. Confirm original and translated captions, safe speech playback, and diagnostics before recording a PASS. In system mode, explicitly accept the endpoint-capture scope, play a non-sensitive YouTube speech video, and verify finalized floating captions. System mode remains captions-only. Then test tray, shortcuts, pause/resume, emergency stop, device removal, network interruption, logout, and Quit. Never infer a pass from a mock or device list.

## Translation latency and resources

No real speech phrase reached Groq, so **speech-end-to-caption, speech-end-to-playback, STT, translation, TTS, transport median/p95, and failure-rate benchmarks are NOT VERIFIED**. A sample count of zero is reported rather than fabricated statistics. The five-second microphone captures measured capture duration and zero drops only; they are not translation latency measurements. Collect at least 30 valid phrases per language pair where practical and separate local monotonic durations from server-reported durations.

One offscreen source-app idle sample measured **84.4 MiB average, 85.4 MiB maximum working set**, with **0.25 process CPU seconds over seven seconds** across eight one-second samples. It was not a packaged app, active interpretation, or sustained-load measurement. A separate 30-scan read-only activity-detection sample measured **13.51 ms average, 13.02 ms p95, 130.6 ms maximum**; one outlier raised the average. This is per-scan wall time, not idle CPU percentage. Active RAM/CPU, 10-minute memory growth, worker counts after a real session, and packaged footprint are **NOT VERIFIED**. The short offscreen app exited; the bounded capture and loopback workers stopped.

## Hosted workflows and security

The existing CI checks backend tests and Python audit, frontend tests/build and a high-severity production npm audit, desktop bridge regression, Docker image builds and Nginx syntax. The new manual Windows workflow checks desktop/bridge tests, dependencies, PyInstaller resources, executable and extracted smoke, checksum, notices and size. **Neither Phase 36 hosted workflow has run on these uncommitted changes.** `release-candidate-validation.yml` is prepared to use a unique disposable Compose project and PostgreSQL volume on Linux, run mocked WebSocket tests, migrate, serve the actual frontend/API proxy, test disposable registration/login/CSRF/WebSocket start-stop/logout, back up, restore into a second database, and remove the containers/volume. It deliberately uses a fake provider key and sends no paid audio. This is container and protocol validation, not real Groq translation or HTTPS/WSS staging.

Local `pip check` passed in the backend and desktop environments. Local `pip-audit` and `npm audit` could not contact advisory services because outbound access was restricted; they are **NOT VERIFIED** locally. Hosted audits remain mandatory. React Router and React Router DOM resolve to **6.30.6**. Two moderate `react-router` advisories still list the 6.x line as affected: [SSR hydration constructor injection](https://github.com/advisories/GHSA-337j-9hxr-rhxg), which explicitly excludes Declarative Mode (used here), and [backslash-based open redirect](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6), which requires attacker-controlled navigation paths. Existing navigation is route-config based, and Phase 36 narrowed post-login history return paths to ASCII IDs and rejected encoded separators/backslashes. This mitigates the application's known untrusted path entry point; it does **not** remove the dependency advisory or prove all future navigation safe. Two newer high-severity React Router advisories published in December 2026 affect only 7.x/8.x [SSR route-manifest expansion](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f) and [vendored turbo-stream deserialization](https://github.com/advisories/GHSA-qhgm-jj2j-75wj); the current 6.30.6 package is outside their listed ranges. A reviewed React Router upgrade is a separate release decision; no forced upgrade was applied.

Existing authentication, Argon2, HttpOnly session cookie, CSRF, WebSocket Origin, audio/body limits, provider quotas, user isolation, desktop in-memory credentials, TLS verification, opt-in capture, history defaults, and captions-only system routing were retained. Existing backend tests cover many controls; hosted HTTPS/WSS, license obligations of exact packaged wheels, user-level abuse and external penetration testing remain unverified.

The frontend's full suite had 5-second timing failures under the default worker count while heavy processes were active (first run: four, second run: one). The implicated navigation test passed alone (five tests, 4.43 seconds total), and the complete suite passed with **two Vitest workers** without changing assertions or timeouts. CI now uses `npm test -- --maxWorkers=2`. The evidence supports resource contention as a plausible cause; an application timing defect has not been ruled out until hosted repeated runs.

## Automated verification

| Check | Local result |
| --- | --- |
| Backend `python -u -m pytest -vv --timeout=90 --timeout-method=thread` | **298 passed, 2 skipped** in 61.13 seconds; includes the disposable smoke-script safety guard. |
| Frontend `npm test -- --maxWorkers=2` | **198 passed** across 37 files in 62.15 seconds. |
| Desktop companion and bridge tests | **120 passed** in 21.15 seconds. |
| TypeScript and Vite production build | **PASS**; 1,637 modules transformed, build completed in 12.35 seconds. |
| Backend and desktop `pip check`, Python compilation, `git diff --check` | **PASS**. Git reports line-ending conversion warnings for some existing Windows files, with no whitespace errors. |
| Local Docker/Compose, hosted Windows packaging, hosted Linux stack, dependency advisories | **NOT VERIFIED**; Docker/WSL are intentionally absent locally and neither hosted workflow has run on this working tree. |

## Private staging plan (not deployed)

Use one private HTTPS origin with `/` to static frontend, `/api/` to one persistent FastAPI worker, and `/ws/` upgraded to that worker. Use a dedicated staging PostgreSQL database/role and no production user data. Keep `APP_ENV=production`, exact `PUBLIC_ORIGIN`/allowed origins, secure cookies, host and proxy checks, separate Groq secret, Azure disabled unless deliberately provisioned, bounded provider limits, and internal-only diagnostics. Review migrations and take a backup before applying them; restore to a **separate** disposable database, check Alembic head and application compatibility, then retire the test database. Configure TLS certificate renewal, monitoring of readiness/errors/queue depth, and a rollback to a previous application image while preserving schema compatibility. Follow [deployment guide](DEPLOYMENT_GUIDE.md) and [backup/restore procedure](DATABASE_BACKUP_RESTORE.md). No domain, certificate, infrastructure purchase, DNS change, or deployment is assumed.

## Release decision and next approval

**NOT READY.** Real English-to-Hindi/Marathi microphone and YouTube translation, desktop captions/tray/hotkeys, active resource use, sustained reliability, hosted Windows packaging, Linux container integration, HTTPS/WSS, database recovery on a hosted environment, and dependency/license review remain release blockers. Before any commit/push, review the three proposed commit groups above and the staged diff. Trigger the manual Windows and Linux workflows only after an approved push; download the Windows artifact only after checking local free space and obtaining separate approval. Do not publish a GitHub Release yet.
