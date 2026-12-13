# Phase 39A — Private beta infrastructure

## Status and release gate

Infrastructure is prepared, **beta access is not activated**. `BETA_INVITES_ENABLED` defaults to `false`; keep `AUTH_REGISTRATION_ENABLED=false` in staging. Phase 39's physical-device, hosted pairing, 30-phrase, 30-minute, and security checks remain release gates. Do not invite testers until those gates pass and the database migration is applied to the approved environment.

## Controlled registration

- Migration `20261213_05` adds `beta_invitations`: UUID, SHA-256 code digest, normalized email, expiration, redemption and revocation timestamps, redeemed user reference, creation timestamp. No raw code is stored. Codes contain 256 bits of random entropy, are bound to one email and expire after 1–168 hours.
- The trusted operator CLI issues a code once: from `backend/`, run `python -m app.auth.invites create --email tester@example.com --ttl-hours 72` using the server's private `DATABASE_URL`. Deliver the displayed code through an approved private channel; do not put it in logs, tickets or command arguments. Save the invitation ID for revocation. Revoke an unused code with `python -m app.auth.invites revoke --id UUID`.
- After release approval and migration, set `AUTH_REGISTRATION_ENABLED=false` and `BETA_INVITES_ENABLED=true`. This permits only invited, email-matched registration; it does not open public registration. The code is consumed atomically in the same transaction as account creation. Missing, expired, reused, revoked, or wrong-email codes receive the same 403 response. Registration retains trusted-Origin checks, JSON validation, request-size limits, and per-IP rate limiting. Login, cookies, CSRF and session handling are unchanged.
- Invitation state lives in PostgreSQL and survives Render restarts. In-process rate limits and metrics reset on restart. Deployment remains one worker. The operator CLI is intentionally unavailable to ordinary web users and has no public issue/revoke endpoint.

## Onboarding and feedback

The existing first-run walkthrough now explains Windows helper pairing, explicit permission and system-audio scope. It does not request capture permission or enable history. The Help Center provides a feedback category and bounded text field. Users explicitly preview and download a local JSON report, then share it using an approved private channel. Diagnostic inclusion is optional and uses the existing whitelisted session snapshot. There is no feedback upload, automatic transcript collection, support email, or backend feedback store. The preview warns against credentials, codes, email addresses, raw speech and transcripts; users must review their own text before sharing.

## Free-tier resource and operational protections

- `WS_MAX_CONNECTIONS_PER_USER=2` remains. New `WS_MAX_CONNECTIONS_TOTAL=12` caps simultaneous WebSockets per backend process. Existing bounded audio queues, provider semaphore, per-user request limits, rate-limit handling, idle timeout, and secure shutdown remain. Configure lower ceilings after measured load evidence if necessary.
- Existing bounded diagnostics track translation requests, failures, stage latency, WebSocket connections and browser reconnections. New process-local counters track redeemed/rejected beta invites and desktop pairing failures; no code, email, transcript or audio is a metric label. Browser diagnostic export remains opt-in and privacy-safe.
- [Render Free](https://render.com/docs/free) can spin down after 15 minutes without inbound traffic and may restart; this cannot be treated as an always-on service. [Neon Free](https://neon.com/faqs) has compute/storage/egress quotas. [Groq rate limits](https://console.groq.com/docs/rate-limits) are organization-level and vary by model/account. No exact remaining quota or private beta capacity has been measured. Review the live provider dashboards before inviting users.

## Deployment sequence after Phase 39 gates

1. Back up the approved staging database. Apply `python -m alembic upgrade head` from the reviewed revision; confirm `python -m alembic current` reports `20261213_05`.
2. Confirm `APP_ENV=production`, `AUTH_REGISTRATION_ENABLED=false`, secure cookies, exact `PUBLIC_ORIGIN`, exact Origin validation, database TLS, and one worker. Keep `BETA_INVITES_ENABLED=false` until the explicit beta activation decision.
3. After approval, enable invitation mode and restart the backend. Issue only the planned tester codes through the trusted operator environment. Confirm wrong/expired/reused codes fail and approved registration succeeds, without sharing codes in logs.
4. Monitor connection rejections, provider rate limits, translation failures and memory. Revoke unused codes or disable `BETA_INVITES_ENABLED` to close enrollment.

## Verification

| Requirement | Status | Evidence |
| --- | --- | --- |
| Invitation issue, email binding, single use, expiry and revocation | AUTOMATED TESTED | `backend/tests/test_auth.py`; local results recorded below. |
| Closed public registration, Origin and rate limit | AUTOMATED TESTED | Existing auth tests plus beta regression tests. |
| Process-wide WebSocket cap and release | AUTOMATED TESTED | `backend/tests/test_beta_resource_limits.py`. |
| Onboarding and feedback export | AUTOMATED TESTED | Frontend auth/feedback tests; manual UI review still pending. |
| Full local backend suite | PASS | `335 passed, 2 skipped`. One timing-sensitive pre-existing test failed on the first broad run (reported zero for a mocked 20 ms sleep), then passed in isolation and on the second full run. No timing assertion or application timer was changed. |
| Full local frontend suite | PASS | `241 passed`, two workers. An initial parallel run with backend/build contention failed a Help fixture and had worker-start timeouts; the fixture dependency was corrected, then the full frontend suite passed twice. |
| Full desktop and bridge suite | PASS | `146 passed` with Qt offscreen. |
| TypeScript and production build | PASS | `npm run typecheck` and `npm run build` passed after the final idle-polling edit. |
| Python compilation, pip integrity, migration SQL | PASS | `compileall`, backend/desktop `pip check`, and Alembic offline SQL to `20261213_05` passed. This does not prove a live PostgreSQL upgrade. |
| Local dependency audits | NOT VERIFIED | `npm audit` could not reach the registry; backend `pip_audit` was blocked by local socket permissions; desktop virtualenv has no `pip_audit`. Hosted CI audits remain required. |
| Hosted migration and invitation redemption | NOT VERIFIED | No staging migration or beta activation performed. |
| Physical microphone, WASAPI, 30-phrase latency and 30-minute session | NOT VERIFIED | Phase 39 real-device release gates remain. |
| Hosted CI on `15b8381` | PASS | [CI #88](https://github.com/vedddev/Tallkbuddy/actions/runs/49133889605): backend, frontend, desktop-regression and docker-build jobs passed. Backend pip-audit, full npm audit and production npm audit steps passed. |

No real-device or paid provider tests were run in this phase. CI success does not activate beta access or satisfy the Phase 39 release gates.
