# Deployment preparation — not a deployment record

## Same-origin Compose layout

The frontend Nginx container serves React and proxies `/api` and `/ws` to one non-public FastAPI container. A PostgreSQL container uses a named volume. An **external HTTPS proxy** terminates TLS and forwards to the Compose frontend's loopback-only port. [`compose-tls-proxy.conf.example`](compose-tls-proxy.conf.example) is a host-Nginx example; replace its domain and certificate paths. Validate its syntax and certificate before public exposure. Do not publish the backend or database ports.

Both Docker builds use the repository root as their context. This preserves the frontend's existing import of `shared/languages.json`; the root `.dockerignore` keeps local environment files, virtual environments, and dependencies out of the context. `frontend/.dockerignore` does not apply when the context is the repository root. The direct frontend image command is `docker build -f frontend/Dockerfile .`.

Docker was unavailable in this development environment; these images and Compose services have **not** been built or started here. CI has build steps, but a hosted run must confirm them.

1. Set `POSTGRES_USER`, `POSTGRES_DB`, and `POSTGRES_PASSWORD` privately for Compose. Create ignored `backend/.env.production` from the documented variables. Set `APP_ENV=production`, exact `PUBLIC_ORIGIN`, matching `CORS_ORIGINS`, `DATABASE_URL` using host `db`, and private `GROQ_API_KEY`. Keep Azure disabled unless provisioned.
2. Review the migration SQL and back up the target database. For a new disposable environment, create the database using Compose's PostgreSQL service. Never point this procedure at the existing development or production database.
3. Build and validate locally once Docker is available:

```sh
docker compose -f compose.production.yml config
docker compose -f compose.production.yml build
docker compose -f compose.production.yml up -d db
docker compose -f compose.production.yml run --rm backend python -m alembic upgrade head
docker compose -f compose.production.yml up -d backend frontend
docker compose -f compose.production.yml ps
```

4. Confirm `/api/health` and `/api/health/ready` through the HTTPS host, secure cookies, CSRF rejection, WSS upgrade, and exact Host/Origin rejection. Run the release checklist with a disposable account and real browser.

The backend image uses a two-stage wheel build and a non-root runtime user. The frontend image uses a Node 24 build stage and a non-root Nginx runtime. Static frontend dependencies come from `package-lock.json`; Python direct requirements are bounded but not fully locked. Pin and review immutable image digests for a release artifact. CI does not deploy.

## Proxy and scaling rules

The host TLS proxy must overwrite `X-Forwarded-For` and `X-Forwarded-Proto`. The inner proxy forwards those values. The backend trusts forwarded headers because its container port is private to the Compose network; changing that network boundary requires a new proxy-trust review. WebSocket upgrade and a 190-second read timeout are configured. Request bodies are capped at 11 MiB by both proxies. Uvicorn limits WebSocket frames to 1 MiB by default; coordinate changes with `WS_MAX_AUDIO_BYTES`.

Use one backend worker initially. Rate limits, connection counts, and diagnostics are process-local. Do not claim horizontal scaling until shared limits and cross-worker behavior are tested. Provider quota, cost controls, database pool sizing, and 10-minute real-audio reliability need staging measurements. TalkBuddy plays translated speech locally and does not inject it into meeting applications.
