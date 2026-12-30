# Production configuration

Use one HTTPS origin for the React app, `/api`, and `/ws`. `APP_ENV=production` validates the required values before serving and rejects unsafe settings. Keep all secrets in `backend/.env.production` or a secret manager, never in a Vite variable or Git. The example file is [`backend/.env.example`](../backend/.env.example).

| Setting | Production rule |
| --- | --- |
| `PUBLIC_ORIGIN` | Exact HTTPS origin without trailing slash; also determines trusted Host. |
| `CORS_ORIGINS` | Empty or JSON list containing only `PUBLIC_ORIGIN`; never `*`. |
| `DATABASE_URL` | `postgresql+asyncpg` URL for the dedicated database; Compose host is `db`. URL-encode special password characters. |
| `GROQ_API_KEY` | Private provider key. No live provider calls in health checks. |
| `AUTH_COOKIE_SECURE` | Leave unset or `true`; production rejects `false`. Session cookies are HttpOnly and SameSite=Lax by default. |
| `AZURE_TTS_ENABLED` | `false` unless explicitly enabled with private key, region, and resource endpoint. |
| `HTTP_MAX_BODY_BYTES` | Default 11 MiB; greater than `AI_MAX_AUDIO_BYTES`, and matched by proxy body limits. |
| `AI_USER_RATE_LIMIT`, `AI_RATE_WINDOW_SECONDS` | Per-user, per-process AI request quota; default 120 final requests per 60 seconds. Interim has a separate half-sized quota. |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | Limit for opening one database connection. Default 15, range 1–60. |
| `HEALTH_CHECK_TIMEOUT_SECONDS` | Longest wait for the database before `/api/health/ready` returns 503. Default 10, range 0.1 to 30. Keep it well above the time a cold connection takes. |
| `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW`, `DATABASE_POOL_TIMEOUT_SECONDS` | Size for one backend worker and database capacity. |
| `WS_MAX_AUDIO_BYTES`, `WS_IDLE_TIMEOUT_SECONDS`, `WS_PROCESSING_TIMEOUT_SECONDS` | Align with Uvicorn frame cap and proxy read timeout. |
| `DIAGNOSTICS_SYSTEM_ENABLED` | Must be `false` in production. |

Build the frontend without `VITE_API_BASE_URL` for same-origin requests. A cross-origin production value now fails closed in the browser. `VITE_BACKEND_URL` is only the local Vite proxy target. No session tokens are written to local or session storage.

The backend uses database-backed random session tokens and does not need a session-signing secret. Registration/login limits and AI/meeting limits are in memory; the initial supported deployment is **one backend worker**. PostgreSQL sessions use a pre-ping pool and short command/pool timeouts. Expired/revoked session rows still require a reviewed retention cleanup job; do not run an unreviewed delete against a live database.
