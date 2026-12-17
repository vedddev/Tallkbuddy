# Authentication 403 investigation and fix

Branch: `feature/phase38-staging`

## Confirmed cause

The running local Vite server had silently selected `http://127.0.0.1:5174` after port 5173 was unavailable. FastAPI's development Origin allowlist contains only the exact `localhost:5173` and `127.0.0.1:5173` origins, plus explicitly configured `CORS_ORIGINS`. Through the 5174 Vite proxy, the actual responses were:

| Request | Status | Safe response detail |
| --- | --- | --- |
| `GET /api/auth/me` without a session | 401 | `Not authenticated` (expected) |
| `POST /api/auth/login` | 403 | `Untrusted origin` |
| `POST /api/auth/register` | 403 | `Untrusted origin` |

Vite now uses `strictPort: true` on port 5173. If that port is occupied, it exits with `Port 5173 is already in use` instead of starting on an untrusted origin. The backend allowlist, CSRF checks, session cookies, and production security settings are unchanged. An explicitly chosen alternative Vite port still requires an exact matching entry in backend `CORS_ORIGINS` and a FastAPI restart.

React StrictMode also remounted the auth provider's initial effect in development, causing duplicate `/api/auth/me` requests. The frontend now shares only an in-flight session probe; a later mount revalidates the session. The login and registration form guards against a second submit before React renders its disabled state. A 403 `Untrusted origin` response now shows an actionable, safe message. Backend logs record an `untrusted_origin` category without recording the supplied header, cookies, or credentials.

## Local configuration

- `APP_ENV=development`
- `DATABASE_URL`: a reachable **dedicated local development PostgreSQL** database using `postgresql+asyncpg`; keep it only in `backend/.env` or the process environment.
- `AUTH_REGISTRATION_ENABLED=true` when testing registration. It defaults to enabled in development; production remains closed unless explicitly configured otherwise.
- `CORS_ORIGINS`: exact development browser origins if using a nonstandard Vite port. The two port-5173 loopback origins are already allowed in development.
- `VITE_BACKEND_URL=http://127.0.0.1:8000` for the local proxy. Leave `VITE_API_BASE_URL` unset for same-origin HTTP.
- Open `http://127.0.0.1:5173` consistently. Do not mix it with `localhost` after cookies have been set. `PUBLIC_ORIGIN` and `BACKEND_ORIGIN` are for hosted production configuration, not the ordinary local setup.

Production still requires exact HTTPS `PUBLIC_ORIGIN`, secure cookies, same-origin HTTP proxying, exact Origin validation, and the existing Render WSS ticket flow. No public registration or wildcard CORS was enabled.

## Verification

- Before fix, the real Vite 5174 proxy returned the 401/403/403 responses above.
- With Vite on 5173, unauthenticated `/me` returned 401 and intentionally invalid registration reached validation (422), proving that Origin validation no longer intercepted it. A second Vite instance failed visibly on occupied port 5173 instead of moving to another port.
- A valid register → login → authenticated `/me` → CSRF-protected logout → unauthenticated `/me` → login sequence passed against a disposable in-memory test database with the exact development Origin. Invalid credentials, CSRF rejection, production cookie restrictions, and untrusted Origin checks remain in the backend suite.
- Backend: **330 passed, 2 skipped**. Frontend: **237 passed**. Desktop website-control and launch tests: **11 passed**. TypeScript check and frontend production build: **passed**.
- The running backend was configured to use a remote database and returned `/api/health/ready` **503 `Database unavailable`**. A live login through that instance timed out; no account was created in the remote database. Successful sign-in against the user's configured local PostgreSQL remains **NOT VERIFIED** until readiness is 200 and an existing account or a disposable local test account is used. Do not treat the isolated database test as a live hosted login.

## Safe manual completion

1. Configure a dedicated local database privately in `backend/.env`; do not send credentials in chat or commit them. Restart FastAPI and verify `/api/health/ready` returns 200.
2. Restart Vite. Open the printed `http://127.0.0.1:5173` address. If Vite reports that 5173 is occupied, free the port or deliberately configure another exact allowed origin on both sides.
3. With registration enabled only for local development, register a disposable local test account. Sign in, refresh a protected page, sign out, and sign in again. Verify login does not produce an Origin 403 and that the CSRF cookie is sent on logout.
4. Verify an invalid password receives the generic 401 response. Check that an untrusted Origin is still rejected with 403. Do not send passwords, cookies, or connection strings when reporting results.
