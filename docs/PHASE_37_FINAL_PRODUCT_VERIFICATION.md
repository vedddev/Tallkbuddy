# Phase 37: final product verification

Evidence recorded on **2026-12-09** and updated after hosted validation on **2026-12-10**. Decision: **NOT READY for release**. This phase freezes feature work and records local checks separately from manual Windows, provider, and hosted validation. No merge, deployment, provider request, or audio recording was made during this review.

## Release-candidate submission review

The user subsequently approved reviewable commits and a push. Before staging, the complete changed-path list was checked for live `.env` files, databases, logs, virtual environments, certificates, generated binaries, and archives; none were present. The changed text files and staged native-pairing additions were scanned for credential-like patterns without a finding. Every screenshot in `docs/ui-review/phase37/` was opened for review. Public images show the documentation pages; protected-page images use a clearly fake `visual@example.invalid` account and empty API responses. No real pairing code, personal transcript, credential, or user account is visible. The JSON contains only route, viewport, theme, heading, and alert information from the mock probe.

The submission regression rerun found a Windows Qt local-socket test that started its sender before the test event loop could service connections. The isolated test failed with an empty receive list, while a direct event-loop probe delivered the validated origin. The test now starts the sender when Qt's event loop begins and still asserts both real socket delivery and the sender result. No production handoff or authentication behavior was relaxed. The full desktop suite then passed.

Submission rerun: backend **307 passed, 2 skipped**; desktop and bridge **136 passed**; frontend **220 passed** with two workers; TypeScript, production build, Python compilation, and `git diff --check` passed. Dependency audit results below are from the same unchanged dependency sets. PR #3 was already closed and merged, so the approved changes were submitted in [draft PR #5](https://github.com/vedddev/Tallkbuddy/pull/5), with a link placed on PR #3. No merge or release was performed.

## Worktree and release scope

- Branch: `feature/phase20-glossary`; the validated code HEAD was `e8a6261` and was pushed to the same remote branch. PR #5 is open and draft.
- PR #3 is **closed and merged**; PR #5 covers this subsequent work.
- Submitted groups: native helper pairing/window lifecycle and tests; frontend WebSocket disconnect messages and tests; public `/docs` landing/articles/search and tests; Phase 37 report/checklist/screenshots and documentation-illustration CSS fix; CI smoke and security-audit corrections.
- Changed and untracked path review found no `.env` files, databases, logs, audio recordings, certificates, executable files, or ZIP artifacts. The tracked `backend/.env.example` and `frontend/.env.example` are examples. Phase 37 PNG screenshots and a mock-only layout-results JSON are intentional review artifacts. A targeted scan of changed tracked lines found no apparent API key, cookie, private-key block, or plaintext password assignment. This scan is a guard, not a substitute for staged-diff review before a commit.

## Verification matrix

`PASS` means the stated evidence was observed. Automated results do not prove a real browser, device, provider, or packaged executable works.

| Area | Status | Evidence and limitation |
| --- | --- | --- |
| Public documentation routes and search | AUTOMATED PASS | Frontend tests cover public `/docs`, 12 real topic routes, direct articles, keyboard search, navigation, theme, code copy, and registry-backed language names. Production frontend build passed. |
| Visible Chrome public-page review | PASS for sampled layouts | Chrome 158.0.8127.108 ran in a separate visible profile controlled through DevTools. The public landing, documentation landing/article, login, and registration routes were inspected in dark/light themes at 360 and 768 px; documentation was also inspected at 1024, 1440, and 1920 px. All 24 sampled cases had the expected page heading and no document-level horizontal overflow. Six screenshots are in `docs/ui-review/phase37/`. This was automated Chrome inspection, not a human walkthrough. |
| Protected workspace visual review | MOCKED BROWSER PASS for layout only | A temporary, test-only fetch shim supplied a fake account and empty API responses to Chrome. Dashboard, translator, microphone, meeting, intelligence, history, glossary, diagnostics, profile, settings, and help were sampled at 360 and 1440 px in both themes (44 route/theme/width cases). Requested routes rendered and no case had document-level horizontal overflow. The native meeting panel has no page `h1` by design; one microphone sample had no `h1` in the timed snapshot. See `docs/ui-review/phase37/mocked-workspace-results.json` and representative screenshots. The backend was not running; Vite logged unsuccessful local `/api/auth/me` proxy attempts. This does not verify real authentication, account data, or end-to-end behavior. Tablet/1920 protected layouts and human accessibility review remain open. |
| Documentation illustration overlap | FIXED; CHROME RECHECKED | On the light 1440 px documentation landing, the floating Listening card covered the start of a sample Hindi caption. Shifted `.docs-float-one` left by 28 px in `frontend/src/styles.css`; the after-fix Chrome screenshot shows the Devanagari line unobstructed. |
| Windows protocol registration | PASS | `python -m desktop_companion --register-protocol` succeeded with the existing desktop virtual environment. The per-user `talkbuddy://` handler was read back from HKCU and points to `pythonw.exe` plus the source launcher, with only `%1` as the URI argument. This supports a windowed launch; it does not prove the GUI appears without a console in a user session. |
| Native pairing: Copy Code, Open Native Helper, Paste, Connect, cancel, expiration, duplicate launch | AUTOMATED PASS; MANUAL NOT VERIFIED | Desktop/frontend tests passed. No account was paired interactively in this phase; the user could not participate in live Windows checks. No pairing code, cookie, or credential was recorded. |
| Floating widget appears only after authorized capture | AUTOMATED PASS; MANUAL NOT VERIFIED | Existing desktop tests cover lifecycle and shared session state. No live capture or on-screen widget observation occurred. |
| Real YouTube WASAPI and microphone translation in Hindi, Marathi, English | NOT VERIFIED | No recording, finalized live phrase, Groq request, or provider result in this phase. The user's previous approval for non-sensitive tests was not used while the user was unavailable. |
| 15–30 minute continuous speech, pause/resume/stop/logout, WebSocket interruption | NOT VERIFIED live | Mocked backend, frontend, and desktop regressions passed. No sustained device or network-fault session was run. |
| Translation latency | NOT VERIFIED | Valid live phrase count: **0**. Median, p95, transport, STT, translation, caption, and TTS latency: **unavailable**. |
| Idle/active CPU and RAM | NOT VERIFIED in this phase | No current interactive desktop resource trace. Phase 36 has a short offscreen idle sample, which must not be treated as packaged or active-session performance. |
| Local backend tests | PASS | `307 passed, 2 skipped` using the backend virtual environment. |
| Local frontend tests | PASS | `220 passed` across 41 files with `--maxWorkers=2`. |
| Local desktop and bridge tests | PASS | `136 passed`. |
| TypeScript and production frontend build | PASS | `npm run typecheck` and `npm run build` exited 0. |
| Python compilation and dependency consistency | PASS | `compileall` for backend, desktop companion, and bridge passed; `pip check` passed in both backend and desktop virtual environments. |
| Local dependency audits | PASS for tested environments | Full `npm audit`: **0 vulnerabilities**. Installed backend `pip-audit`: **no known vulnerabilities**. The final hosted Windows package audit also found no known vulnerabilities. |
| Diff whitespace check | PASS | `git diff --check` exited 0. |
| Hosted CI for validated code HEAD `e8a6261` | PASS | [Push run 48470702075](https://github.com/vedddev/Tallkbuddy/actions/runs/48470702075) and [PR run 48470708761](https://github.com/vedddev/Tallkbuddy/actions/runs/48470708761) completed successfully. |
| Hosted Windows portable build | PASS for workflow checks; interactive use NOT VERIFIED | [Manual run 48470726786](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786): 136 desktop tests passed; strict dependency audit found no known vulnerabilities; PyInstaller, packaged and extracted smoke tests, and artifact upload passed. A headless smoke does not prove interactive Windows pairing or audio. |
| Hosted Linux disposable stack | PASS for workflow checks | [Manual run 48471194653](https://github.com/vedddev/Tallkbuddy/actions/runs/48471194653): Docker stack, Nginx, frontend, health, registration/login, CSRF, WebSocket Origin/start/stop, logout, and cleanup passed; mocked WebSocket tests: 61 passed. `pg_dump` and `pg_restore` into a separate disposable database, revision/user-count equality checks, and Alembic on the restored database passed. Revision: `20261121_03 (head)`. This is not a private staging or production restore. |
| Production HTTPS/WSS, migration backup/restore, recovery, and external security review | NOT VERIFIED in deployed environment | Disposable Linux database backup/restore passed in hosted CI; no private staging or production deployment was modified. HTTPS/WSS, production recovery, and external review remain release gates. |

## Browser review and remaining manual checks

The first two visible-Chrome launches exited before DevTools became available; a later isolated-profile launch succeeded. The protected-page probe used a fake account and made no successful authenticated backend or provider request. Vite attempted to proxy some `/api/auth/me` calls to the stopped local backend and logged `ECONNREFUSED`; this is expected for an offline layout probe but leaves authenticated behavior unverified. Screenshots are labeled by route, viewport, theme, and `mocked` where applicable. The public docs illustration defect was corrected during this review.

Complete a human interactive walkthrough of `/`, `/login`, `/register`, `/dashboard`, `/translate`, `/microphone`, `/meeting`, `/meeting-intelligence`, `/history`, `/glossary`, `/diagnostics`, `/profile`, `/settings`, `/help`, `/docs`, and `/docs/native-helper` with a real account. Repeat both themes at approximately **360, 390, 768, 1024, 1440, and 1920 px**. Check navigation, menus, form labels and keyboard focus, dialogs, caption readability, article sidebars/TOC, search, reduced motion, and session safety. The mock screenshots cannot establish these interactions.

## Native helper and live-audio procedure

From `F:\talkbuddy` in PowerShell, with local PostgreSQL and the development backend configured:

```powershell
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion --register-protocol
.\desktop_bridge\.venv\Scripts\python.exe -m desktop_companion
```

Open `/meeting` in the normal browser, sign in, choose Native Desktop Mode, then test **Connect Native Helper → Copy Code → Open Native Helper → Paste → Connect**. Switch between Chrome and the native dialog before connecting. Test cancel, expiration, a second launch, and helper shutdown. Confirm a protocol launch opens no terminal and that the floating widget stays hidden until an explicitly consented capture actually starts.

For live checks, use only non-sensitive speech or a non-sensitive YouTube speech video and explicitly approve each capture. Record the current microphone or playback endpoint, original and translated captions for English, Hindi, and Marathi, floating-widget visibility, Pause/Resume/Stop/logout cleanup, network interruption recovery, and any safe error category. Run a 15–30 minute continuous session only while a person can observe recording indicators and stop it. Collect measured per-phrase latency and CPU/RAM samples; report median and p95 only with a stated sample count. Native endpoint loopback may include several applications and remains captions-only.

## Submission, hosted fixes, and package evidence

The approved work was committed in reviewable groups and pushed without force to `feature/phase20-glossary`: `064cc8c` native pairing, `a64f1c5` WebSocket recovery, `4498504` documentation, `31b49af` Phase 37 evidence, `f89f2bc` hosted smoke fixes, `6c94b2e` package evidence output, `52fc458` strict audit and patched pytest, and `e8a6261` Qt test lifecycle. [Draft PR #5](https://github.com/vedddev/Tallkbuddy/pull/5) remains open and unmerged.

Two first-run workflow defects were fixed. The disposable-stack smoke used an `.invalid` email that Pydantic correctly rejected with 422; it now uses the reserved `example.com` test domain. The Windows smoke treated a windowed executable launch as synchronous; it now waits for the child and checks its exit code. A subsequent Windows run exposed `pytest 8.4.2` advisories (PYSEC-2026-1845) and a PowerShell audit step whose later command could mask audit failure. The workflow now pins patched `pytest 9.2.0` and fails immediately for each nonzero native-command exit. Under strict audit, a Qt worker test encountered a Windows access violation during teardown; a session-scoped `QApplication` fixture now keeps Qt alive across those thread tests. Repeated local desktop suites passed and final hosted Windows tests passed. No authentication or provider controls were weakened.

The final Windows workflow created a portable ZIP with SHA-256 `53df42d178a501cff0448e253911b1143a0b0337f04bf9c9e560d7c67c5cfa4e`. The ZIP is **60,320,824 bytes (57.53 MiB)**; extracted files total **144,745,384 bytes (138.04 MiB)**. [Artifact 16366260256](https://github.com/vedddev/Tallkbuddy/actions/runs/48470726786/artifacts/16366260256) was uploaded by GitHub Actions; it was not downloaded or launched interactively on the local laptop. The GitHub artifact wrapper has a separate digest and size; the checksum above is for the portable ZIP inside it. The workflow includes bundled license notices, but a manual contents review of the artifact remains open.

The final Linux disposable-stack run tested the actual containerized frontend, backend, proxy, and PostgreSQL path. It also created a database backup and restored it into a separate disposable database, checked migration revision and user count against the source, and ran Alembic on the restored database. The workflow did not print the counts, so this report does not infer them. All containers, network, and volume were removed by the workflow. These hosted checks do not establish production HTTPS/WSS behavior or production backup recovery.

## Release recommendation

**NOT READY.** Human browser interaction with a real account, interactive website-to-helper pairing, real Hindi/Marathi/English translation, sustained-session reliability, actual latency and active resource measurements, HTTPS/WSS in a deployed environment, and artifact contents/interactive launch review remain unresolved. Preserve the current security controls and capture-consent model while completing these gates.
