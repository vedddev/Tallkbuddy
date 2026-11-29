# TalkBuddy security review — Phase 28

This is a code audit and local test record, not a penetration test or production certification.

| Severity | Finding | Status |
| --- | --- | --- |
| High | Production accepted a forged HTTP Host when Origin was otherwise trusted. | Fixed: `TrustedHostMiddleware` uses the validated `PUBLIC_ORIGIN` hostname. Tested. |
| High | Frontend build and CI used end-of-life Node 20. | Changed to Node 24 LTS; hosted CI/container build still unverified. [Node release status](https://nodejs.org/en/about/previous-releases). |
| Medium | Authenticated REST and WebSocket clients had concurrency limits but no rolling per-user final-request quota. | Fixed with a process-local shared AI limiter; interim snapshots have a separate bound. Tested with mocked providers. |
| Medium | The backend had no early declared HTTP body-size rejection. | Added a configurable `Content-Length` cap. The reverse proxy must still enforce an actual body cap, including chunked uploads; the backend must not be publicly reachable. |
| Medium | A rendering error could blank the authenticated workspace. | Added a generic error boundary that reveals no exception content. Tested. |
| Medium | The saved-session intelligence view loaded only 50 messages. | Now assembles up to 300 messages/300 KB and reports omitted phrases. Tested. |
| Low | Starlette TestClient warned that plain `httpx` is deprecated. | `httpx2` added to development requirements after focused compatibility tests; production `httpx` remains for Azure. [Starlette TestClient guidance](https://www.starlette.io/testclient/). |
| Deployment risk | Login/AI/meeting limits and metrics are per process. | Start with one worker; use shared enforcement before multiple workers or replicas. |
| Deployment risk | Real audio, live providers, TLS, backup restore, Docker builds, and production load are unverified. | Mandatory release gates remain open. |

## Controls reviewed

Argon2id password hashes, random opaque session cookies (hashes at rest), expiry/revocation, Secure/HttpOnly/SameSite production cookies, CSRF checks, exact Origin validation, strict production CORS, user-owned database queries, bounded pagination, WAV validation, WebSocket idle/size limits, provider timeouts/concurrency, history opt-in, and bounded diagnostics are present. The session design uses no separate signing secret. The production public origin is the authoritative browser origin. Credentials and transcripts must never be placed in URLs, logs, or browser storage.

Translation, glossary, transcript, question, and summary content are passed as untrusted data under separate application instructions. Meeting responses are schema-validated and evidence references checked. Prompt injection remains a residual risk requiring live adversarial testing; no prompt design can guarantee elimination.

## Operational boundaries

- Keep the backend and database on a private network. Only the trusted HTTPS proxy may reach the frontend container. The Compose backend trusts forwarded headers from its private container network; do not publish its port or attach untrusted containers to that network.
- The outer TLS proxy must overwrite client-provided `X-Forwarded-For` and `X-Forwarded-Proto`. Never use a client-supplied forwarded address for rate limiting.
- `HTTP_MAX_BODY_BYTES` checks declared length. Nginx `client_max_body_size` is the required streaming body cap. Uvicorn `--ws-max-size` and application WAV validation jointly bound WebSocket frames.
- In-memory rate limits reset on restart and do not coordinate across workers. Provider account quotas and billing limits must be configured separately.
- Regular users have no detailed system diagnostics in production. Restrict logs and database backups as sensitive operational data.

## Dependency audit

`pip check` passed locally. `npm audit --offline --omit=dev` reported zero cached production advisories, but an offline cache cannot prove current safety. Local `pip-audit` could not reach PyPI's advisory API because network access was denied. CI now runs online Python and npm dependency audits; a hosted run is needed to verify both checks. Dependency ranges still permit changes between builds; capture and review a resolved lock or image digest before release.
