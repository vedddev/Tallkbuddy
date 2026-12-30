# Phase 39B.2 — Hosted database readiness

**Status:** implemented and tested locally on `feature/phase38-staging` (2026-12-27). Deployed since then as `11cdd16`. The readiness limit was raised on 2026-12-30; see "Follow-up" below.

## Follow-up: 503 on the first check after a deploy (2026-12-30)

After each of the three deployments that followed `11cdd16`, the first `/api/health/ready` request returned 503 and the later ones returned 200.

- **Measured:** after an idle period, the first check took 3.84 s and returned 200. `/api/health/live` took about 0.95 s from the same machine. So the database needed about 2.9 s, almost exactly the 3-second limit.
- **Cause:** the limit was the same size as a normal cold connection. Any extra delay, such as a new process or Neon waking up, turned a healthy database into a 503. This is inferred from the timings; the Render logs have not been reviewed.
- **Fix:** `HEALTH_CHECK_TIMEOUT_SECONDS` now defaults to 10. A check still returns as soon as the database answers. A database that refuses connections still gives 503 at once, and a silent one gives 503 after 10 s.
- **Test:** `test_default_deadline_covers_a_cold_hosted_connection` uses a connection that takes 3.5 s. It returned 503 before the change.
- If Render sets `HEALTH_CHECK_TIMEOUT_SECONDS`, that value overrides the default.

Neon is in Singapore and Render is in Oregon. Moving them to the same region would shorten every database request, but it is a separate infrastructure change.

## Root cause

`/api/health/ready` gave the database 3 seconds, and cancelled the connection attempt when that time ran out. Opening a new connection takes many network round trips. When they add up to more than 3 seconds, the check fails even if the database is healthy, and the cancelled attempt leaves nothing in the pool. The next check starts again from zero.

### Confirmed

- **Hosted pattern.** Three separate series of requests on 2026-12-27 returned 503 twice, then 200 (the third series continued with 200). Failures took 4.0–5.2 s. Later successful checks took about 1.17 s, against about 0.31 s for `/api/health/live`.
- **Local reproduction, original code.** A disposable PostgreSQL 18 sat behind a proxy that added a fixed delay. Four checks were made at each round-trip time (RTT):

| Added RTT | Original code | New code |
| --- | --- | --- |
| 0 ms | 200 ×4 | 200 ×4 |
| 50 ms | 200 ×4; first 1.2 s | 200 ×4; first 1.3 s |
| 100 ms | 200 ×4; first 2.4 s | 200 ×4; first 2.4 s |
| 200 ms | **503 ×4**, about 3.9 s each, 8 connections opened | 503, then 200 ×3; 1 connection opened |
| 300 ms | **503 ×4**, about 4.3 s each, 8 connections opened | 503, then 200 ×3; 1 connection opened |

- **Two related defects**, also reproduced with the original code. When the database refused connections, login returned an unhandled **500**. When the database accepted a connection but never answered, login was still waiting after 8 s, because no connect timeout was set and the driver default is 60 s.
- **A third defect**, found while testing the fix. If a pooled connection died without being closed, login returned 500.

### Assumptions, not confirmed

- The hosted 503s have this cause. The timings match, but the Render log lines with the error type have not been reviewed.
- The hosted round trip is roughly 115 ms. This is estimated from the 0.87 s difference between warm readiness and liveness, using the local measurements. It would suggest that Render (Oregon) and Neon are in distant regions. Neon's region was later confirmed as Singapore. The checked-in blueprints specify Singapore for Render.
- Neon wake-up time adds to the first connection. It has not been measured. The fix does not depend on it.

## The change

1. **A probe that survives the deadline** (`backend/app/db/readiness.py`). Each check still waits at most `HEALTH_CHECK_TIMEOUT_SECONDS` (3 s at the time, now 10 s) and still returns 503 if the database has not answered. The probe now continues in the background, so the connection reaches the pool and the next check can use it. Concurrent checks share one probe, so health traffic holds at most one pooled connection. A finished result is never reused: a 200 always means `SELECT 1` succeeded while that request was waiting.
2. **Bounded connection time.** New optional setting `DATABASE_CONNECT_TIMEOUT_SECONDS`, default 15. A probe is stopped after the connect and command limits combined (30 s by default), and at shutdown before the engine is disposed.
3. **Predictable errors** (`backend/app/db/session.py`). Network errors and timeouts while connecting or running a statement become `DatabaseUnavailableError`, a `SQLAlchemyError`. The existing handler turns that into a sanitized 503. Other exceptions are not translated.
4. **Dead pooled connections are replaced.** A pool ping that gets no answer now counts as a disconnect, so the pool reconnects instead of failing the request.

The 3-second limit was not raised in this change, because a longer limit alone would not have kept the slow connection. The follow-up above raised it once hosted timings showed that a normal cold connection takes about that long. Authentication, CSRF, Origin checks, TLS verification and the public response format are unchanged. No migration or dependency was added, and no environment change is required.

## Files changed

| File | Change |
| --- | --- |
| `backend/app/db/readiness.py` | New shared probe |
| `backend/app/api/health.py` | Uses the shared probe |
| `backend/app/db/session.py` | Connect timeout, error translation, guarded ping |
| `backend/app/core/config.py` | `database_connect_timeout_seconds` |
| `backend/app/main.py` | Creates the probe; stops it at shutdown |
| `backend/tests/test_database_readiness.py` | New, 13 tests |
| `backend/tests/test_database.py`, `backend/tests/test_advanced_diagnostics.py` | Existing health tests adapted to the new probe; assertions kept |
| `docs/PRODUCTION_CONFIGURATION.md` | Documents the new setting |

## Tests

| Check | Result |
| --- | --- |
| Complete backend suite, default configuration | PASS: 348 passed, 2 skipped (live Groq and PostgreSQL opt-in tests) |
| Original and new code compared on disposable PostgreSQL | See the table above |
| Statement timeout, server-closed connection, silent connection on disposable PostgreSQL | Recovered. No connection left checked out, except by a probe still running |
| All five migrations on an empty disposable PostgreSQL 18 | Applied; version `20261213_05` |
| Opt-in PostgreSQL integration test | **FAIL, and it fails the same way on the original code** |
| Frontend and desktop suites | Not rerun for this backend-only change. Before it, on `3c4d657`: 241 and 146 passed |
| Docker image build | Not run; Docker is unavailable on this machine |

The integration test registers `@example.invalid` addresses, which the installed email validator rejects with 422. Its cleanup then fails as well, because it reuses a database engine across event loops. The test is skipped by default, so CI does not show the failure. It was left unchanged as a separate task.

The new tests cover success, connection timeout, refused connection, unexpected errors, recovery, status codes, shared probes, client disconnects, shutdown and connection cleanup.

## Remaining risks

- **The first check after an idle period can still return 503.** That is accurate, because the database has not answered yet. Retry before treating it as an outage.
- **A probe stuck on a dead network path** can delay recovery until its limit, 30 s by default. Checks return 503 during that time.
- **Login after an idle period may be slow**, because it waits for the same connection setup.
- **Distance is not fixed by code.** If Render and Neon are in different regions, every database request pays for it.
- **Readiness checks connectivity, not the schema.** The hosted migration version was confirmed separately as `20261213_05`.

## Manual hosted verification

Render deploys this branch **on commit**, so pushing it also deploys the backend.

1. Before pushing, run `SELECT version_num FROM alembic_version;` in the Neon SQL Editor. Expect `20261213_05`. Stop if it differs.
2. In Neon, note the project region and compare it with Render's Oregon region.
3. In the Render logs, search for `Database health check failed` and note the word in brackets. `TimeoutError` supports the root cause above.
4. After an approved deployment, leave the service idle for at least 15 minutes. Then request `https://tallkbuddy.onrender.com/api/health/ready` four times, a few seconds apart. Expect at most a brief run of 503s, then steady 200s.
5. Search the logs for `Database answered after the health check deadline`. Its `duration_ms` is the real time taken by the first connection.
6. Sign in with an existing account after another idle period. Record the time and result.

To roll back, redeploy `557306b` in Render. No database change needs to be reversed.
