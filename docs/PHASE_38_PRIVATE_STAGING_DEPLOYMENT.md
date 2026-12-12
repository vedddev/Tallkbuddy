# Phase 38: private staging deployment preparation

## Status and architecture

**Prepared, not deployed.** No VPS, domain, DNS record, real TLS certificate, provider credential, or staging account is available in this workspace. No audio recording or paid provider request was made. The release decision remains **NOT READY** pending private staging and real-device checks.

Use one public HTTPS origin for React, `/api/`, and `/ws/`. A host Nginx proxy terminates TLS and enforces an approved-tester IP allowlist. It forwards to the Compose frontend bound to host loopback `127.0.0.1:8080`; the frontend Nginx proxies `/api/` and `/ws/` to one FastAPI worker. PostgreSQL is on a separate internal Compose network with no host port. Host loopback is an internal proxy boundary, not a browser or desktop production URL. The browser uses relative same-origin paths. Windows Desktop accepts the configured HTTPS origin and derives WSS for translation; certificate verification remains enabled.

The backend relay, rate limits, active WebSocket registry, and diagnostics are process-local. **Keep one backend worker and one backend container.** Do not scale horizontally until shared relay and quota enforcement exist. Persistent PostgreSQL storage is a named Compose volume; deleting that volume deletes the database. Never use `down --volumes` on the staging host.

## Changes and security controls

- Production defaults to closed registration. `AUTH_REGISTRATION_ENABLED=false` keeps it explicitly closed after approved testers have been enrolled. Existing accounts can still log in. The check runs before database dependency resolution. For a new private database, temporarily enable registration only behind the allowlist, enroll approved testers, then disable it and restart the backend.
- `docs/staging-nginx.conf.example` requires a private allowlist file, defaults to `deny all`, serves only TLS, and sends `X-Robots-Tag: noindex, nofollow, noarchive`. A missing allowlist prevents Nginx from loading. Search-engine directives supplement access control; they do not replace it.
- The Compose frontend remains bound to host loopback. The database has no host port and joins only the internal data network. The frontend joins only the edge network; backend joins both. Container logs rotate at 10 MiB × 3 files per service.
- Uvicorn and inner Nginx access logs are disabled to avoid routine IP addresses and query strings in logs. FastAPI retains structured endpoint, status, duration, request ID, and safe error-category logs. Never log credentials, codes, cookies, raw audio, transcript, or question content.
- Secure, HttpOnly session cookies, CSRF, exact Host/Origin checks, existing WebSocket limits, heartbeat, timeouts, and capture consent remain unchanged. Azure TTS stays disabled by default. System diagnostics remain disabled in production.
- The portable desktop shows no default backend origin when frozen. A tester must enter the HTTPS staging origin or use the validated website launch URI. Source-checkout development still defaults to local loopback; remote plain HTTP remains rejected.

## Infrastructure and indicative monthly cost

For a **small private test cohort**, start with approximately 2 vCPU, 4 GiB RAM, 80 GiB SSD, Ubuntu LTS, Docker Compose, host Nginx, and a separately protected backup destination. This is a starting size, not a capacity guarantee. A current published example is DigitalOcean Basic 2 vCPU/4 GiB at **US$24/month**, with 80 GiB included SSD. Optional 20 GiB block storage would add **US$2/month** at US$0.10/GiB; a separate object-storage bucket starts at **US$5/month**. Thus an illustrative VPS + object-storage budget is **about US$29/month**, or **US$31/month** with that extra volume, before taxes, domain, bandwidth overages, provider usage, backup transfer, and any other services. Prices and availability must be rechecked before purchase. Sources: [Droplet pricing](https://www.digitalocean.com/pricing/droplets), [volume pricing](https://docs.digitalocean.com/products/volumes/details/pricing/), [object-storage pricing](https://www.digitalocean.com/pricing/spaces-object-storage). No provider or region is selected or purchased by this plan.

Groq and optional Azure charges depend on real requests and their current contracts; no usage or monthly provider bill is estimated here. Keep `WS_INTERIM_ENABLED=false`, Azure disabled, a small approved tester cohort, and conservative AI/meeting rate limits. Review provider dashboards and quotas before enabling live tests.

## Private staging configuration checklist

1. Obtain approval for a VPS and domain, an exact `STAGING_HOST`, a valid trusted TLS certificate, and the approved tester CIDRs. Do not use a placeholder origin for live deployment. Choose a DNS-01 certificate flow if port 80 stays closed.
2. Restrict firewall ingress to SSH from administrators and HTTPS from tester CIDRs. Keep PostgreSQL and backend ports unexposed. Create `/etc/nginx/talkbuddy-staging-allowlist.conf` with one `allow CIDR;` per approved range. The template's `deny all;` stays in place. Test denial from an unapproved source.
3. Create a dedicated staging database and staging-only provider key. Do not copy production users, transcripts, sessions, or keys. Create private `backend/.env.compose` with `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD`, and `TALKBUDDY_HTTP_PORT=8080`. Create private `backend/.env.production` from [`staging-backend.env.example`](staging-backend.env.example), replacing every blank or placeholder value with the exact HTTPS `PUBLIC_ORIGIN`, database URL using host `db`, and staging Groq key. Nonempty placeholders are not guaranteed to fail validation. URL-encode special password characters. Keep both files mode 600 and outside Git. Use `CORS_ORIGINS=[]` for same-origin access.
4. Keep `APP_ENV=production`, `AUTH_COOKIE_SECURE=true`, `AUTH_REGISTRATION_ENABLED=false` after enrollment, `DIAGNOSTICS_SYSTEM_ENABLED=false`, `AZURE_TTS_ENABLED=false`, and `WS_INTERIM_ENABLED=false`. The backend fails startup for missing production origin, PostgreSQL URL, Groq key, insecure cookies, or wildcard CORS. `VITE_API_BASE_URL` must be unset when building the frontend; no key belongs in Vite variables or the portable executable.
5. Decide backup retention, encrypted off-host destination, restore owner, alerting, and provider spending limit before allowing tester data. The included backup script only creates a private local dump; off-host encryption/upload and retention require an operator-selected destination.

## VPS deployment procedure (after infrastructure approval)

Use a reviewed immutable commit SHA, not an automatically moving branch. Install Docker Engine/Compose, host Nginx, a valid certificate, and host firewall using the VPS operator's approved procedure. From the checked-out repository root:

```sh
chmod 600 backend/.env.compose backend/.env.production
docker compose --env-file backend/.env.compose -f compose.production.yml config --quiet
docker compose --env-file backend/.env.compose -f compose.production.yml build
docker compose --env-file backend/.env.compose -f compose.production.yml up -d --wait db
docker compose --env-file backend/.env.compose -f compose.production.yml run --rm backend python -m alembic current
docker compose --env-file backend/.env.compose -f compose.production.yml run --rm backend python -m alembic upgrade head
docker compose --env-file backend/.env.compose -f compose.production.yml up -d --wait backend frontend
docker compose --env-file backend/.env.compose -f compose.production.yml ps
```

For an **existing** staging database, take and verify a backup before `alembic upgrade head`; review the pending migration and its rollback limitations. Do not run destructive migrations against production. Copy and edit [`staging-nginx.conf.example`](staging-nginx.conf.example) on the host, replacing every `STAGING_HOST` and certificate path with actual values; create the allowlist first. Run `sudo nginx -t`, then reload host Nginx. Do not open a public DNS/firewall path until the allowlist, TLS, and secure-cookie checks pass. The internal Compose port remains loopback-only.

Use an approved test account and an allowlisted browser to verify HTTPS frontend, `/api/health/live`, `/api/health/ready`, secure/HttpOnly cookies, login/logout, CSRF rejection, exact Origin/Host rejection, WSS upgrade, and noindex headers. Verify the unapproved source gets a denial. Then test website-to-desktop single-use code exchange, authenticated WSS, explicit consent, widget status, and cleanup on a Windows tester machine. Do not record sensitive audio. Live translation requires a separately approved provider test and actual measurements.

## Backup, restore, update, and rollback

Create a root-owned private backup directory outside the web root and run [`staging_backup.sh`](../scripts/staging_backup.sh) from the repository root with `TALKBUDDY_BACKUP_DIR` set. It uses `pg_dump` inside the database container, writes a temporary mode-600 dump, atomically renames it, and creates a SHA-256 sidecar. Schedule it daily with a systemd timer (for example `OnCalendar=*-*-* 02:00:00 UTC`, `Persistent=true`) under a restricted service account; configure the private Compose env file and backup directory in that service. Monitor exit status and free disk space. Encrypt and copy backups off-host using the chosen storage policy; test restore regularly. Local dumps alone are not disaster recovery.

To test a backup, create a **new disposable database** in staging, verify the checksum, restore into that database, compare `alembic_version` and expected user counts, and run `alembic current` against the restored URL. Never restore into the active database. The hosted disposable-stack workflow performs this procedure with CI-only data; real staging restore remains a gate.

For a reviewed disposable restore, run from the repository root after setting the private Compose environment. Substitute the exact backup filename and use a new database name that is not in use:

```sh
cd /srv/talkbuddy
sha256sum -c /private/backups/talkbuddy-staging-YYYYMMDDTHHMMSSZ.dump.sha256
docker compose --env-file backend/.env.compose -f compose.production.yml exec -T db sh -c 'exec createdb -U "$POSTGRES_USER" talkbuddy_restore_test'
docker compose --env-file backend/.env.compose -f compose.production.yml exec -T db sh -c 'exec pg_restore --no-owner -U "$POSTGRES_USER" -d talkbuddy_restore_test' < /private/backups/talkbuddy-staging-YYYYMMDDTHHMMSSZ.dump
docker compose --env-file backend/.env.compose -f compose.production.yml exec -T db sh -c 'exec psql -U "$POSTGRES_USER" -d talkbuddy_restore_test -Atc "select version_num from alembic_version"'
docker compose --env-file backend/.env.compose -f compose.production.yml exec -T db sh -c 'exec psql -U "$POSTGRES_USER" -d talkbuddy_restore_test -Atc "select count(*) from users"'
```

Compare the revision and count with the active staging database; then point a disposable backend process at the restored database and check readiness. Remove the disposable database only after recording evidence and confirming no client uses it. The commands above deliberately do not drop any database.

For an update, record the current SHA, back up, review migration SQL, check out the next approved SHA, rebuild, migrate, and restart one service at a time using the Compose commands above. Confirm readiness and WSS before admitting testers. For a failed application-only update, check out the prior approved SHA, rebuild and restart backend/frontend, then recheck readiness. If the schema changed incompatibly, stop writes and restore a verified backup into a **replacement** database after review; do not blindly run Alembic downgrade or overwrite the live volume. Keep old images and the prior commit available until rollback is validated.

## Monitoring and verification status

Poll public liveness/readiness only from an allowlisted monitor; readiness checks PostgreSQL with a bounded timeout and makes no paid AI call. Review `docker compose ps`, `docker stats --no-stream`, bounded structured backend logs, WebSocket active/disconnect/idle counters, provider timeout/rate-limit categories, and backup timer status. Current process metrics do not represent multiple workers. Browser diagnostics can show measured caption/playback latency for each current session; unavailable values remain unavailable. Do not expose detailed process diagnostics publicly.

Local automated checks: backend **310 passed, 2 skipped**; desktop and bridge **142 passed**; frontend **220 passed**; TypeScript and frontend production build **passed**; Python compilation and `pip check` **passed**; npm audit **0 vulnerabilities**; backend pip-audit **no known vulnerabilities**. Local Docker/Compose, Nginx, and Windows package execution are **NOT VERIFIED** because Docker and WSL are not installed locally.

Hosted evidence for commit `83886946c69cfc577ba8c2a701657a3a23072ec6`:

| Check | Result | Evidence |
| --- | --- | --- |
| Branch CI | PASS | [CI run 48478737102](https://github.com/vedddev/Tallkbuddy/actions/runs/48478737102) completed successfully. |
| Disposable Linux stack | PASS | [Run 48478792068](https://github.com/vedddev/Tallkbuddy/actions/runs/48478792068): 61 focused WebSocket tests; TLS Nginx syntax; Compose image build and container Nginx syntax; PostgreSQL migrations; frontend, health, registration, login, CSRF, WebSocket Origin, start/stop and logout smoke checks; `pg_dump` restored into a separate disposable database with matching migration revision and user count. This used CI-only data and a synthetic certificate. |
| Windows portable package | PASS | [Run 48478795925](https://github.com/vedddev/Tallkbuddy/actions/runs/48478795925): desktop dependency audit found no known vulnerabilities; 142 desktop/bridge tests passed; package and extracted-package self-tests passed; shared language registry and third-party notices included. ZIP: **60,323,352 bytes (57.5 MiB)**; extracted files: **144,745,789 bytes (138.0 MiB)**. ZIP SHA-256: `e5f942fbf298973df1e0bb23ea1859fb6a1d9399a52c27961015866dc8590cbd`. This is a CI artifact, not a published release or real-device audio check. |

The host TLS allowlist, secure cookies, encrypted off-host backup automation, and real staging restore still require validation on an approved staging VPS. The CI database restore proves only the disposable stack procedure.

**NOT VERIFIED:** real staging HTTPS/WSS, approved-tester access restriction, secure cookies in a real browser, native helper pairing to staging, real audio, 10-minute reliability, provider quota, encrypted off-host backups, and staging restore. These are release blockers; no deployment or publication is authorized by this document.
