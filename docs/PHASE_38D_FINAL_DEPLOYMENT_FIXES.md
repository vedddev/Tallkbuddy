# Phase 38D — free-tier deployment fixes

**State:** prepared locally; no staging service provisioned or deployed. Production release remains **NOT READY**. The VPS/Nginx/Compose option remains in `docs/PHASE_38_PRIVATE_STAGING_DEPLOYMENT.md`.

## Decisions and deployment paths

Vercel Hobby currently restricts use to personal, non-commercial projects. A private SaaS trial may not qualify. Confirm eligibility with Vercel before choosing it. The compliant $0 alternative prepared here is **one Render Free Docker web service serving both the Vite build and FastAPI on one HTTPS origin**, with Neon Free for PostgreSQL. The existing Vercel + Render split-host option remains available if the operator confirms plan eligibility. Neither path is reliable always-on hosting: Render Free can spin down after 15 idle minutes and may restart, losing process-local WebSocket tickets, native helper relay state, and in-flight phrases. Do not promise uninterrupted meetings.

| Choice | Browser HTTP and WSS | Configuration | Main constraint |
| --- | --- | --- | --- |
| Preferred free alternative | Same Render HTTPS origin; `/api/*` and `/ws/*` reach FastAPI, other GET paths serve the Vite build | `render-same-origin.yaml`, `Dockerfile.render-same-origin`; `PUBLIC_ORIGIN` = exact Render HTTPS origin; `WS_TICKET_ENABLED=false`; `BACKEND_ORIGIN` unset | Free instance memory and cold starts; access must be restricted to approved accounts |
| Split hosting, only if Vercel Hobby use is eligible | Vercel `/api/*` HTTP rewrite; direct Render WSS with first-frame single-use ticket | `render.yaml`, `frontend/vercel.json`; `PUBLIC_ORIGIN` = exact Vercel origin, `BACKEND_ORIGIN` = exact Render origin, `WS_TICKET_ENABLED=true` | Cookie forwarding and authenticated WSS need live verification; Vercel deployment protection/plan eligibility |

No `VITE_*` variable may contain a secret. The frontend build uses only public origins; Groq and Neon credentials stay in Render's private environment. Registration stays closed (`AUTH_REGISTRATION_ENABLED=false`). The Render URL remains network reachable, so create approved tester accounts by an operator-controlled process before launch and retain backend authentication. `noindex` and Vercel deployment protection alone are not authorization controls.

## Backend, Neon, and security

Both Render Blueprints use a single Uvicorn worker because the native helper relay, WebSocket ticket store, and rate limits are process-local. The backend uses exact browser Origin and trusted Host validation, Secure HttpOnly session cookies, CSRF-protected writes, session revocation, bounded WebSocket messages and provider queues, liveness at `/api/health/live`, and DB readiness at `/api/health/ready`. The Docker fallback sets `FRONTEND_DIST_DIR=/app/frontend/dist`; the app refuses to start without an index file. Missing API routes and assets return 404 rather than an SPA page. The frontend is never served from a database or runtime writable directory.

Split-host tickets are issued only to an authenticated session after CSRF and Origin checks. The ticket is random, expires after 30 seconds, is hashed in the bounded process-local store, and is removed under a lock at first consumption. It is bound to both the issuing user and session; the live DB session is checked again when WSS connects, so expired or revoked sessions fail. The ticket travels in the first WSS frame, never in the URL, browser storage, or normal logs. A Render restart loses outstanding tickets; the browser must request a new one and never replays ambiguous audio. The direct WSS Origin remains exact. Native helper pairing continues to use its separate authenticated session and single-use pairing code; it must be rechecked after a restart.

Use a Neon **direct** PostgreSQL URL for migration, converted to `postgresql+asyncpg://` for the Python app, with `DATABASE_TLS_REQUIRED=true`. The database connection code provides a CA-validated TLS context with hostname checking and rejects unsupported `channel_binding` rather than silently dropping it. Keep `DATABASE_POOL_SIZE=2`, `DATABASE_MAX_OVERFLOW=0`, and one worker initially; measure actual RAM and connections before changing them. The backend may reach Neon only with a server-side credential. No real Neon connection, migration, backup or restore was attempted in this phase.

Run migrations once from a trusted operator shell after privately setting `DATABASE_URL` and `DATABASE_TLS_REQUIRED=true`:

```bash
cd backend
python -m alembic current
python -m alembic upgrade head
python -m alembic current
```

Back up with `pg_dump --format=custom --dbname="$NEON_DIRECT_LIBPQ_URL" --file="$STAGING_BACKUP"`, encrypt off-host, and restore only into a **separate disposable** database using `pg_restore --no-owner --no-acl --dbname="$NEON_DISPOSABLE_RESTORE_URL" "$STAGING_BACKUP"`. Verify Alembic head and readiness against the restored copy. Do not echo URLs, run shell tracing, or restore over the active DB. See the Phase 38C guide for the full procedure.

## Dashboard setup (do not deploy until approved)

1. **Neon:** create a Free staging project and dedicated database in an available region near Render. Save direct and runtime URLs in a secret manager. Verify Free allowances and disable or avoid paid upgrades. Use a separate disposable branch/database for restore tests.
2. **Render same-origin alternative:** import `render-same-origin.yaml` from the reviewed staging branch with manual deploys only. Select Free Docker web service and repository root build context. Set `PUBLIC_ORIGIN` to the assigned exact `https://...` Render origin, `DATABASE_URL` to the private asyncpg Neon URL, `GROQ_API_KEY` privately. Keep the Blueprint's production, secure cookie, TLS, closed registration, and single-worker settings. Do **not** set `BACKEND_ORIGIN` or `WS_TICKET_ENABLED=true`. Check the Docker build fits Free memory before inviting testers.
3. **Vercel split-host option:** only after plan eligibility review, set project Root Directory to `frontend`, include source outside root for `shared/languages.json`, install `npm ci`, build `npm run build`, output `dist`, and use `frontend/vercel.json`. Set `VITE_WS_ORIGIN=https://tallkbuddy.onrender.com`; leave `VITE_API_BASE_URL` unset. The build checks this exact match against the static `/api/*` rewrite. Remove the obsolete `RENDER_BACKEND_ORIGIN` setting if present. Enable deployment access controls appropriate to approved testers. Verify the `/api/*` rewrite forwards `Set-Cookie` and CSRF cookies through real login and logout. In Render import `render.yaml`, set `PUBLIC_ORIGIN` to the canonical Vercel HTTPS origin, `BACKEND_ORIGIN=https://tallkbuddy.onrender.com`, `WS_TICKET_ENABLED=true`, and the private Neon/Groq settings.
4. **Native helper:** configure its existing backend origin to the approved Render HTTPS origin and verify WSS and pairing on the actual host. The helper uses its own session and explicit capture consent; no provider key goes into the Windows package.

The Vercel proxy and Render WSS behavior, free-tier memory fit, account plan eligibility, cold-start recovery, and native helper status synchronization require actual hosted checks. Do not assume a successful local test proves them.

## Windows Qt handoff and regression record

The combined desktop suite exposed an order-sensitive local handoff test. Its sender previously ran in a Python thread inside the same Qt process as the receiver. That did not model the actual protocol handoff, which launches a second process, and could starve the receiver's Qt event loop. The test now uses a separate Python process launched asynchronously through Qt `QProcess`, allowing the receiver's event loop to service the socket. The handoff function now returns success only after the receiver's `ok` acknowledgement; a mere socket connection is insufficient. No test was skipped and no arbitrary sleep was added. A concurrent frontend/backend/desktop run still timed out with the intermediate blocking `subprocess.Popen` version; this led to the nonblocking `QProcess` change. The final combined suite passed **142 tests on three consecutive local runs** (44.05s, 40.20s, 36.98s). The [hosted CI run 48583333038](https://github.com/vedddev/Tallkbuddy/actions/runs/48583333038) passed three consecutive Windows desktop attempts: 142 tests in 16.20s, 20.89s, and 15.20s (job IDs 149282801042, 149283675917, 149284692980).

Ticket tests cover CSRF, exact Origin, one-use, expiration, user/session binding, logout revocation, restart loss, and absence from captured logs. Same-origin tests cover SPA deep links, built assets, missing API/assets, and startup validation. Backend full suite: **320 passed, 2 skipped** locally and in hosted CI. Frontend: **223 passed**, TypeScript and Vite build passed locally and in hosted CI. Backend/desktop `pip check`, backend offline Alembic SQL and Python compilation passed locally. Local npm audit and Python dependency audits reported **zero known vulnerabilities** at the time of testing; the hosted frontend npm and backend Python audits passed. Hosted CI built the backend, frontend, and same-origin Docker images, checked image dependencies/assets, validated Compose and Nginx; the overall [run 48583333038](https://github.com/vedddev/Tallkbuddy/actions/runs/48583333038) concluded **success**. Local Docker remains unavailable by user instruction. No live Render, Vercel, Neon, or provider endpoint was tested.

## Remaining release gates

- Three hosted Windows desktop runs and Linux CI Docker/build/audit jobs passed on commit `1eb39a3` (see evidence above). The evidence-report-only follow-up commit still requires its own CI run.
- Operator verifies Vercel Hobby eligibility or chooses the same-origin Render alternative; no paid plan is authorized.
- Real Render and Neon credentials, migration, backup and disposable restore are available and verified.
- Real first-party login/CSRF, Set-Cookie forwarding (if split-host), WSS Origin and ticket tests, native helper pairing, and cold-start/restart behavior pass on actual URLs.
- Real browser and Windows audio capture, latency, CPU/RAM, provider quota, and sustained reliability checks pass with explicit capture/provider approval.

## Provider references

- [Vercel Hobby terms](https://vercel.com/docs/plans/hobby)
- [Render Free limitations](https://render.com/docs/free)
- [Render Docker hosting](https://render.com/hosting/docker)
- [Neon Free plan](https://neon.com/pricing)
