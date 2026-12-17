# Phase 38C — Vercel, Render, Neon staging preparation

**Status: prepared locally; no cloud service provisioned or deployed.** This is a private, approved-tester staging design, not a production readiness claim. The existing VPS/Compose/Nginx deployment remains available.

## Architecture and security boundary

| Browser request | Public route | Backend route | Authentication |
| --- | --- | --- | --- |
| React pages, including `/docs` and protected deep links | Vercel HTTPS | Static Vite assets and SPA rewrite | Existing browser session |
| HTTP API | Vercel `/api/*` | External rewrite to Render `/api/*` | Secure, HttpOnly host-only browser cookie; CSRF cookie and header on writes |
| Live translation WebSocket | Render `wss://.../ws/translate` | Single FastAPI process | Short-lived, single-use ticket issued by same-origin, CSRF-protected `POST /api/ws-ticket` |
| Native helper | Render HTTPS/WSS | Existing desktop API and relay | Existing desktop pairing and its separate authenticated session |
| PostgreSQL | Neon | Backend and migration runner only | `DATABASE_URL` in private server configuration; verified TLS |

The browser cookie is first-party on the Vercel host. It is **not** sent to Render's direct WSS host. The browser obtains a 30-second one-use ticket via `/api/ws-ticket`, keeps it only in memory, and sends it as the first WebSocket frame. The server accepts no translation control or audio before ticket validation. The ticket is never placed in a URL, localStorage, a log, or a Vite asset. A session lookup is performed before processing and on subsequent messages, so revocation still applies. Existing same-origin cookie WebSocket clients remain compatible. The ticket store and native helper relay are process-local; use exactly one Render worker and one instance.

The frontend bounds the ticket request to 75 seconds so a Render cold start can complete, then presents a retry message if it cannot. Explicit Stop aborts the pending request and cannot open a late WebSocket. An expired ticket requires a fresh authorization; ambiguous audio is never replayed.

Ticket issuance is limited to 30 attempts per user per minute, with at most one outstanding ticket per browser session and 256 pending tickets per process. The unauthenticated first-frame wait has 16 slots and a five-second deadline. These are process-local controls, not distributed global limits.

The Render backend accepts only the configured `PUBLIC_ORIGIN` as browser `Origin`, and only the exact public frontend and backend hostnames as HTTP `Host` values. Credentialed wildcard CORS remains prohibited. Registration is closed by default. `PUBLIC_ORIGIN` must be the final canonical Vercel HTTPS origin. Do not use rotating preview URLs without explicitly reviewing their origin and account access.

## Files and settings

- `render.yaml`: manual deployment trigger, one worker, Render `$PORT`, liveness probe, bounded graceful shutdown, Free plan, Python 3.11.18, small connection pool and provider concurrency. The service builds from the **repository root** so the backend can load `shared/languages.json`; Uvicorn starts after changing to `backend`. Confirm the pinned patch is available on the chosen Render runtime before deploy.
- `frontend/vercel.json`: static external `/api/*` rewrite to `https://tallkbuddy.onrender.com/api/*`, SPA fallback for documentation and protected page refreshes, and `X-Robots-Tag: noindex`. The Vite build checks that `VITE_WS_ORIGIN` matches this rewrite when running on Vercel.
- `backend/.env.example` and `frontend/.env.example`: sample settings only. Do not commit real `.env` files.
- `BACKEND_ORIGIN`: exact Render HTTPS origin used for trusted Host validation. `PUBLIC_ORIGIN`: exact Vercel HTTPS origin used for Origin and CSRF checks.
- `WS_TICKET_ENABLED=true`: permits the one-use first-frame WSS authentication path. Leave false for single-origin VPS deployments.
- `DATABASE_TLS_REQUIRED=true`: strips `sslmode` from the asyncpg URL and provides a CA-validated TLS context with hostname verification to runtime and Alembic engines. Convert the Neon URL to `postgresql+asyncpg://...?...sslmode=require`. Neon may append `channel_binding=require` for libpq; asyncpg does not accept that keyword. Remove it **explicitly** when preparing the asyncpg URL. The application rejects it instead of silently downgrading a requested setting. Verified TLS remains mandatory. Do not change certificate validation to `ssl=require` without verification.
- `VITE_WS_ORIGIN`: public Render HTTPS origin; only the URL is compiled into frontend assets. Never use `VITE_` for secrets. `VITE_API_BASE_URL` is unset in production so HTTP remains same-origin.

In Vercel, set project Root Directory to `frontend`, framework Vite, install command `npm ci`, build command `npm run build`, output `dist`. Enable **Include source files outside of the Root Directory** so `shared/languages.json` stays the single source of truth. Set `VITE_WS_ORIGIN=https://tallkbuddy.onrender.com` and leave `VITE_API_BASE_URL` unset. The static `vercel.json` rewrite already fixes the HTTP backend to that Render origin; `RENDER_BACKEND_ORIGIN` is no longer used. The build fails if the WebSocket origin differs from the API rewrite. Keep automatic production deployment disabled or restrict deployment to an approved branch and review each promotion. Configure Render's `BACKEND_ORIGIN` to the same exact HTTPS origin and `PUBLIC_ORIGIN` to the canonical Vercel HTTPS origin.

For private staging, enable Vercel Authentication on **All Deployments** before sharing a URL, and verify the intended testers can access it on the chosen plan. The September 2026 Vercel change made this scope available at no added charge, but Hobby remains restricted to personal, non-commercial use. A `noindex` response alone does not make a site private. The Render API URL is public; it must continue to enforce TalkBuddy authentication, Origin checks and closed registration independently of Vercel's site protection.

In Render, review the Blueprint and set `PUBLIC_ORIGIN`, `BACKEND_ORIGIN`, `DATABASE_URL`, and `GROQ_API_KEY` privately before any deploy. Keep `AUTH_REGISTRATION_ENABLED=false`, `AUTH_COOKIE_SECURE=true`, `DATABASE_TLS_REQUIRED=true`, and `WS_TICKET_ENABLED=true`. `BACKEND_ORIGIN` is the assigned Render HTTPS origin; it is a configuration value, not a guessed hostname. Do not expose system diagnostics. The frequent platform probe uses `/api/health/live` without a database or paid provider call; `/api/health/ready` checks Neon and **must** be run as an explicit release and post-restart gate. Polling readiness continuously could keep Neon compute active and exceed a Free allowance. Liveness alone does not establish readiness.

The initial Uvicorn command ignores proxy headers and overrides Render's broad `FORWARDED_ALLOW_IPS` default. This avoids trusting caller-controlled `X-Forwarded-For` when the exact ingress peer range has not been verified. It means IP-based login limits may treat several testers behind the same Render ingress as one client; authenticated user limits still key on the user. Inspect Render ingress behavior and configure a narrow trusted proxy range before relying on distinct client IPs. Never set forwarded trust to `*` just to make the rate limiter appear distributed.

For a Windows native helper, select the same exact `BACKEND_ORIGIN` in the existing **Backend server origin** setting, or use the registered website launch handoff that carries only that validated origin. Complete the existing one-time pairing flow. The desktop uses HTTPS/WSS and its own authenticated session; it does not use the browser's one-use WSS ticket. Verify that a Render restart disconnects the relay cleanly and requires deliberate re-pairing. The floating widget may appear only after explicit capture consent.

## Neon migration and recovery plan

1. Create a separate staging Neon project only after confirming its current Free-plan limits and region. Copy its direct (non-pooled) connection string into a secure migration environment; replace the scheme with `postgresql+asyncpg`. Keep the runtime pool at two connections and zero overflow initially. Do not assume Neon's pooled URL is compatible with all Alembic operations.
2. Before deploying, run `python -m alembic current` and `python -m alembic upgrade head` from a trusted backend environment with `DATABASE_URL` and `DATABASE_TLS_REQUIRED=true`. Render Free does not provide a pre-deploy command, so do not rely on one. Do not print the connection string or run migrations concurrently.
3. Take a `pg_dump` backup using a temporary, private staging credential and store it encrypted off-host. Restore with `pg_restore` into a **separate disposable Neon database or branch** and run `python -m alembic current` plus application readiness against that restored copy. Never restore over the active database.
4. On failed deploy, stop traffic and roll back application code to a schema-compatible revision. Alembic downgrades are not assumed safe; restore from the tested backup if schema rollback is required. Retain the old revision and backup until smoke tests pass.

Example commands on a trusted operator shell after secrets have already been loaded privately (do not echo them or use shell tracing):

```bash
cd backend
export DATABASE_TLS_REQUIRED=true
python -m alembic current
python -m alembic upgrade head
pg_dump --dbname="$NEON_DIRECT_LIBPQ_URL" --format=custom --file="$STAGING_BACKUP"
gpg --symmetric --cipher-algo AES256 --output "$STAGING_BACKUP.gpg" "$STAGING_BACKUP"
# Restore only to a separate, empty disposable database or branch:
pg_restore --dbname="$NEON_DISPOSABLE_RESTORE_URL" --no-owner --no-acl "$STAGING_BACKUP"
```

Transfer only the encrypted backup off-host and remove the plaintext copy through the operator's approved secret-handling procedure. `pg_dump`/`pg_restore` use Neon's original libpq URL, while Alembic uses the separately converted asyncpg URL. Backup and restore still require a real disposable database test.

No Neon connection, migration, backup, or restore was run in this phase because no staging credentials were provided.

## Free-tier limits and release gates

The initial monthly hosting target is **$0 only while each account remains within its current Free limits**. This is not a guaranteed zero bill: confirm Vercel, Render, Neon, and Groq account limits and disable upgrades/overages where each provider permits. Render Free can sleep after 15 idle minutes and cold-start on the next request; it can also restart. In-flight WebSocket phrases and the process-local native helper relay will be lost on restart. Clients reconnect with bounded backoff and do not replay ambiguous audio. This is acceptable for a trial, not a reliable always-on interpreter. Avoid paid provider checks until explicitly authorized.

**Plan eligibility blocker:** Vercel Hobby is limited to personal, non-commercial use under its current terms. TalkBuddy is being designed as a SaaS product, so the operator must confirm that this particular private evaluation is eligible before choosing Hobby; otherwise use an approved compliant host or plan. This guide does not authorize a paid plan.

| Service | Initial target | Constraint to verify before creating an account or deploy |
| --- | --- | --- |
| Vercel Hobby | $0/month | Personal, non-commercial eligibility; build/edge limits; tester access |
| Render Free web service | $0/month | 512 MB class, 750 shared free instance-hours, 15-minute idle spin-down, outbound bandwidth and pipeline-minute limits |
| Neon Free | $0/month | Current published allowance is 1 GB storage and 100 CU-hours per project; select a region near Render and watch usage |
| Existing Groq API | Existing account | Check account quota and billing mode; no provider call is made by deployment health checks |

No actual resource usage, network transfer, or billable inference was measured. The $0 figure is a target conditional on plan eligibility and account settings, not a cost guarantee.

Before deployment or release, verify on actual hosted URLs:

- Vercel external rewrite forwards `Set-Cookie` as a first-party cookie; login, CSRF write, logout, and direct-page refresh work with `Secure`, `HttpOnly`, and SameSite policy intact.
- Direct WSS accepts a valid ticket, rejects reuse, expiry, invalid Origin, revoked sessions, and malformed first frames; reconnect obtains a new ticket. Test Render cold start/restart and native helper re-pairing.
- Vercel and Render origins are exact and approved; preview domains, public registration, system diagnostics, and search indexing are constrained. `X-Robots-Tag` is **not** access control; use approved tester accounts and deployment access controls where available.
- Neon migrations, health check, encrypted backup and disposable restore pass. Check actual pool usage and memory on the 512 MB Render Free instance.
- Real browser microphone, tab audio, native helper, Hindi/Marathi captions and playback, WSS, and actual latency measurements pass with explicit consent and provider quota approval.

## Verification record

| Check | Result |
| --- | --- |
| Backend pytest, including ticket, Host, Origin, CSRF and TLS tests | **PASS: 317 passed, 2 skipped** in local Windows virtual environment; no live provider calls |
| Frontend Vitest with two workers | **PASS: 223 passed**. jsdom prints expected test diagnostics for its unsupported navigation and a deliberately thrown error boundary |
| TypeScript and Vite production build | **PASS** locally |
| Desktop bridge pytest and desktop companion pytest, run as separate suites from repository root | **PASS: 55 passed** and **87 passed**, respectively. A combined invocation still gives **141 passed, 1 failed**: `test_local_handoff_only_delivers_valid_origin` reports an empty receiver callback after preceding tests. It passes alone and its file passes alone. This test-order-sensitive Windows Qt handoff remains an investigation item; the separate suite results do not erase the combined failure. The first attempt from `desktop_bridge/` also failed two tests because that is not the suite's required repository-root working directory. |
| Python compilation, pip check, offline Alembic SQL generation | **PASS** locally; no live database touched |
| npm production dependency audit | **NOT VERIFIED**: local npm audit endpoint request failed; no vulnerability result was returned |
| Vercel configuration generation with a synthetic public origin | **PASS** locally; no hosted routing was tested |
| Vercel rewrite, cookie forwarding, WSS, Neon TLS connection and migrations | **NOT VERIFIED** on hosted services |
| Native helper on Render, live translation, free-tier load and cost | **NOT VERIFIED** |

Known limitation: the frontend remains a static Vite app and the existing browser voice fallback still depends on voices installed in the user's browser. Vercel's HTTP rewrite behavior and Render direct WSS must be exercised on real staging hosts before approval to deploy to production.

## Provider documentation

- [Vercel external rewrites](https://vercel.com/docs/routing/rewrites) and [programmatic project config](https://vercel.com/docs/project-configuration/vercel-ts)
- [Vercel Hobby plan restrictions](https://vercel.com/docs/plans/hobby)
- [Vercel Authentication for all deployments](https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan)
- [Vercel monorepo source inclusion](https://vercel.com/docs/monorepos/monorepo-faq)
- [Render Free limitations](https://render.com/docs/free) and [Blueprint fields](https://render.com/docs/blueprint-spec)
- [Neon Free allowances](https://neon.com/blog/how-to-make-the-most-of-neons-free-plan)
- [asyncpg verified TLS modes](https://magicstack.github.io/asyncpg/current/api/index.html)
