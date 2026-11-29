# Phase 28 — Production hardening report

## Files changed in this phase

- Backend: `app/main.py`, `app/core/config.py`, `app/api/ai.py`, `app/ws/translate.py`, `requirements.txt`, `requirements-prod.txt`, `Dockerfile`, `.env.example`, `README.md`, `scripts/load_probe.py`, and targeted security tests.
- Frontend: `src/lib/api.ts`, `src/App.tsx`, `src/components/WorkspaceErrorBoundary.tsx`, `src/pages/MeetingIntelligencePage.tsx`, the associated regression tests, `.env.example`, `README.md`, `Dockerfile`, `.dockerignore`, and `nginx.conf`.
- Operations: root `.dockerignore`, `compose.production.yml`, `.github/workflows/ci.yml`, `README.md`, `docs/nginx.conf.example`, `docs/compose-tls-proxy.conf.example`, and the Phase 28 security, configuration, deployment, backup, and release documents.

Pre-existing uncommitted Phase 25–27 frontend work was preserved.

## Implemented

- Production FastAPI now enforces the validated `PUBLIC_ORIGIN` hostname. Wildcard credentialed CORS is rejected in every environment.
- Declared HTTP bodies above `HTTP_MAX_BODY_BYTES` receive 413 before parsing. The HTTPS proxy remains responsible for a streaming body cap.
- REST AI and final WebSocket requests share a per-user rolling rate limit; interim STT previews have a separate bound. These limits remain process-local.
- The authenticated React workspace has a safe rendering-error fallback. Production API configuration fails closed when pointed to another origin.
- Saved-session intelligence assembles oldest-first pages up to 300 messages/300 KB and reports the omitted count; saved records still lack precise speech timing, so timed SRT is unavailable.
- Multi-stage backend/frontend Dockerfiles, non-root runtime users, loopback-only Compose ingress, persistent PostgreSQL volume, health checks, WebSocket proxy upgrade, security headers, and an outer TLS proxy example were added. These files are preparation, not proof of a working deployment.
- CI now checks Python/npm dependencies, builds both Docker images, and uses Node 24 LTS. The production Python dependency set excludes pytest and SQLite test drivers; `httpx2` is development-only for Starlette TestClient compatibility.
- A bounded in-process load probe uses disposable SQLite and fake provider responses. It makes no Groq/Azure calls.

## Audit outcome

See [Security](SECURITY.md), [Configuration](PRODUCTION_CONFIGURATION.md), [Deployment](DEPLOYMENT_GUIDE.md), [Backup and restore](DATABASE_BACKUP_RESTORE.md), and the [Release checklist](RELEASE_CHECKLIST.md). Existing Argon2id, sessions, CSRF, ownership, Origin, WAV validation, timeouts, provider slots, prompt separation, evidence checks, history opt-in, and Linux WebSocket teardown behavior were retained. No migration was added.

History and glossary filters remain page-local where the API has no server-side filter contract; the UI must keep those labels accurate. Rate limits and operational counters remain process-local, so one worker is the safe initial topology. Prompt injection, malformed provider responses, and model accuracy require continued live review.

## Local load measurement

Command: `python -m scripts.load_probe --requests 20 --concurrency 2` from `backend/` on Windows, Python 3.11.9. Each scenario made 20 requests. Provider responses and WebSocket database lookups were mocked; HTTP history/glossary/auth used disposable SQLite. Only health and WebSocket handshakes used concurrency 2; other scenarios used concurrency 1. The probe reported zero HTTP errors, zero active WebSockets and zero checked-out database connections afterward. Peak traced **Python allocations** were 4.16 MiB; this is not process RSS or production memory use. CPU percentages represent process CPU seconds divided by wall seconds relative to one core, so Argon2 worker threads can exceed 100%. The in-process test client is included.

| Scenario | RPS | Average ms | p95 ms | p99 ms | CPU % of one core |
| --- | ---: | ---: | ---: | ---: | ---: |
| Registration | 8.61 | 116.00 | 165.53 | 171.31 | 241.6 |
| Login | 8.76 | 114.11 | 138.53 | 155.94 | 233.3 |
| Health | 63.23 | 30.51 | 53.33 | 55.47 | 93.9 |
| History | 25.52 | 39.01 | 60.75 | 179.01 | 89.7 |
| Glossary | 38.23 | 24.69 | 34.15 | 35.30 | 95.6 |
| Text translation, mocked | 32.01 | 31.16 | 50.79 | 55.81 | 100.0 |
| Meeting summary, mocked | 38.18 | 26.11 | 36.27 | 41.24 | 95.5 |
| WebSocket handshake, mocked DB | 2.72 | 720.63 | 1356.69 | 1361.48 | 92.1 |

These small, in-process figures are reproducible local observations only. They do **not** establish production capacity or real provider/audio latency. WebSocket handshake numbers include TestClient overhead. PostgreSQL pool behavior under load remains unmeasured.

## Verification and blockers

Full local regression results: backend **292 passed, 2 skipped**; frontend **184 passed** across 35 files; desktop bridge **51 passed**. TypeScript checking, frontend production build, Python `compileall`, `pip check`, Alembic head listing and offline SQL rendering, and `git diff --check` passed. The two backend skips require a dedicated PostgreSQL test database; no destructive migration or restore was attempted against the user's database. React Router future-flag warnings and a pre-existing jsdom navigation warning remain in frontend test output. Cached offline npm production audit reported no advisories. Local `pip-audit` could not reach PyPI's advisory API; hosted CI must run it. Docker, Nginx, PostgreSQL restore, and physical browser/provider flows were unavailable or not authorized here and remain **NOT VERIFIED**. The Starlette/httpx TestClient deprecation disappeared after adding development-only `httpx2`.

TalkBuddy is **not production-ready** based on this phase alone. No deployment, merge, paid provider test, or destructive database operation was performed.
