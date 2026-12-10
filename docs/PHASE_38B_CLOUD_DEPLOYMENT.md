# Phase 38B: free and budget cloud deployment

## Decision and evidence

**Prepared, not provisioned or deployed.** The approved Phase 38 code revision is `83886946c69cfc577ba8c2a701657a3a23072ec6`; the documentation evidence commit is `59efe4d2aa2f1f801766fef3130c8046f1902fcb`. This guide is based on those revisions. No OCI tenancy, server address, domain, DNS access, certificate, staging credentials, or approved tester list is available in the workspace. Do not create a cloud instance, change DNS, buy a VPS, or send provider traffic without the required access and approval. The release decision remains **NOT READY**.

The Phase 38 hosted [AMD64 CI](https://github.com/vedddev/Tallkbuddy/actions/runs/48478737102), [disposable Compose stack](https://github.com/vedddev/Tallkbuddy/actions/runs/48478792068), and [Windows package](https://github.com/vedddev/Tallkbuddy/actions/runs/48478795925) passed. Phase 38B [CI](https://github.com/vedddev/Tallkbuddy/actions/runs/48525817658) and [hosted container validation](https://github.com/vedddev/Tallkbuddy/actions/runs/48525892251) passed on commit `866351c438d909df414ac3981182e3f8e3394433`. The ARM64 job built backend and frontend images, imported backend native dependencies under QEMU, validated Nginx, and ran ARM64 PostgreSQL 16.16. The same run repeated the disposable AMD64 Compose checks successfully. These results establish image compatibility on an emulated ARM64 runner; they do **not** verify an OCI host, real TLS, Windows pairing to staging, or live translation.

## Budget and capacity

Oracle's [Always Free resource limits](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) currently allow the equivalent of **2 Ampere A1 OCPUs and 12 GB RAM** (1,500 OCPU-hours and 9,000 GB-hours monthly), **200 GB total boot/block volume**, and [20 GB Object Storage](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) in the home region. Use one 2-OCPU/12-GB Ubuntu 24.04 AArch64 instance and a 50-GB boot volume as an initial private-staging plan. This is **US$0/month only if all selected resources, region, storage, egress, and account terms remain Always Free eligible**. Do not upgrade the account to overcome capacity errors. Oracle warns that idle Always Free instances can be reclaimed; keep tested backups and a recovery plan. The configuration is a capacity starting point, not measured TalkBuddy usage.

An x86-64 fallback with at least 4 GB RAM is possible, but check the full checkout price before approval. Hetzner's [current cost-optimized page](https://www.hetzner.com/cloud/cost-optimized/) lists a 2-vCPU/4-GB CX23 but currently marks it **unavailable**. Contabo's [price guide](https://help.contabo.com/en/support/solutions/articles/103000428079-contabo-cloud-server-pricing-overview) lists a monthly Cloud VPS 4 at **US$7.70 before VAT**, and its [plan page](https://contabo.com/en/pricing/) lists 8 GB RAM; verify the actual monthly checkout, setup fees, region, architecture, and taxes. Do not order a fallback unless its complete bill fits the **US$10/month** ceiling and the user approves it. A domain or DNS service may also add cost; use an existing authorized domain if available. [Let's Encrypt certificates are free](https://letsencrypt.org/getting-started/), but DNS and server operation are separate costs. Groq usage is not included in the hosting budget and must be capped separately.

No idle/active RAM, CPU, disk, network, or translation-latency numbers were measured on OCI. Once a server exists, collect `free -h`, `df -h`, `docker stats --no-stream`, `docker system df`, `sar` or `/proc/net/dev` deltas, and browser/desktop latency diagnostics under an approved test load. Record p50/p95, sample count, and provider errors; do not infer them from CI mocks.

## Architecture and ARM64 review

The backend uses `python:3.11-slim` and builds dependency wheels in the target image architecture. The frontend uses `node:24-alpine` for build and `nginx:1.27-alpine` for runtime; PostgreSQL uses `postgres:16-alpine`. The shared language registry is copied into the frontend build. No Windows-only desktop dependency is installed in the server containers. The Python dependencies with native code, including `asyncpg`, `argon2-cffi`, `cffi`, and `greenlet`, must still pass the hosted ARM64 build and import test. Docker's [Ubuntu installation guide](https://docs.docker.com/engine/install/ubuntu/) lists both arm64 and amd64 support. The same Compose file serves either architecture; use native images on the server rather than emulation.

Keep **one FastAPI worker and one backend container**: native-helper relay state, connection counts, and rate limits are process-local. Keep the PostgreSQL named volume on persistent block/boot storage, with no published database port. The Compose frontend binds only to host `127.0.0.1:8080`; host Nginx is the sole TLS entry point. The React app uses same-origin `/api/` and `/ws/`; the Windows companion accepts the exact HTTPS origin and derives WSS. Provider keys and database credentials stay in private server environment files, never the frontend or portable executable.

## Provisioning checklist — stop until access and approval exist

### India/Mumbai account handoff

Oracle's [Free Tier signup procedure](https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm) requires the account owner to provide personal details, pass CAPTCHA and email verification, select a permanent home region, accept agreements, and verify a payment card. The owner must complete any phone/OTP checks presented by the live form. Do not send passwords, verification links, OTPs, card numbers, or session cookies to a developer or assistant. Start at [Oracle's official signup](https://signup.oraclecloud.com), choose **India** and **India West (Mumbai), `ap-mumbai-1`**, if offered. Oracle [lists Mumbai as an OCI region](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm), but actual signup and free-shape availability must be checked in the account. The home region cannot be changed after signup. Keep the account on **Free Tier**; do not select Pay As You Go or spend trial credits on non-Always-Free infrastructure. Oracle says card verification may place a temporary authorization hold even for a free account; this is distinct from a purchased resource.

After signup, the owner should report only non-sensitive facts: whether the tenancy is active and remains Free Tier, the selected home region, whether `VM.Standard.A1.Flex` and Ubuntu 24.04 AArch64 are marked **Always Free eligible**, the 2-OCPU/12-GB/50-GB configuration shown in the console, and the console's estimated charge. Do not provision until that estimate is zero and the eligibility labels are visible. An advertised allowance alone is not proof of capacity or a zero-charge order. If Mumbai lacks the shape or the estimate is nonzero, stop and review options with the owner; never upgrade the account automatically.

1. Obtain OCI account access, home region, explicit authorization to create **Always Free only** resources, an approved domain/DNS zone, tester CIDRs, a separate staging Groq key, and a backup recovery owner. If Always Free A1 capacity is unavailable, stop; do not upgrade the account or silently select a paid shape.
2. Create an Ubuntu **24.04 AArch64** image marked Always Free eligible. Oracle's [platform image list](https://docs.oracle.com/en-us/iaas/Content/Compute/References/images.htm) says the standard Ubuntu 24.04 image supports Arm; avoid a different image unless its eligibility is checked. Select 2 OCPUs, 12 GB RAM, and a boot volume within the 200-GB free allowance. Confirm the estimated monthly charge in OCI **before** creation.
3. Add only the administrator's SSH public key. In the OCI Network Security Group, allow TCP 22 only from approved administrator CIDRs and TCP 443 only from approved tester CIDRs. Do not expose 5432, 8000, or 8080. Do not open unrestricted public registration. Mirror the restriction in the host firewall and Nginx allowlist. A public IP is a network address, **not** permission for public product access.
4. Configure a DNS A record for the approved staging host. Obtain a trusted certificate via a DNS-01 ACME flow; the private HTTPS allowlist prevents general HTTP-01 access. Set up automatic renewal with the chosen DNS plugin and verify `certbot renew --dry-run`. No real hostname or credential is supplied by this guide.

## Ubuntu 24.04 host preparation (after provisioning approval)

Generate a dedicated key on the administrator workstation, upload **only the public key** during provisioning, and verify key login before disabling password login. Replace every uppercase placeholder with an approved value. These are instructions, not commands run by this phase.

```sh
ssh-keygen -t ed25519 -f ~/.ssh/talkbuddy-staging -C talkbuddy-staging
ssh -i ~/.ssh/talkbuddy-staging ubuntu@SERVER_IP
sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl gnupg nginx ufw
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from ADMIN_CIDR to any port 22 proto tcp
sudo ufw allow from TESTER_CIDR to any port 443 proto tcp
sudo ufw enable
sudo ufw status numbered
```

Only after confirming a second key-based SSH connection works, set `PasswordAuthentication no` and `PermitRootLogin no` in a dedicated `/etc/ssh/sshd_config.d/` file, run `sudo sshd -t`, and reload SSH. Do not lock out the administrator. Configure OCI ingress rules **before** relying on UFW. Docker may alter host firewall rules; the Compose file publishes only loopback port 8080, and the OCI NSG and Nginx allowlist remain independent controls.

Install Docker Engine and the Compose plugin on the **cloud server only** via [Docker's official Ubuntu apt repository procedure](https://docs.docker.com/engine/install/ubuntu/), including its signed key and `docker.sources` file, then:

```sh
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

Do not add untrusted users to the `docker` group; its privileges are effectively root. No Docker Desktop or WSL installation is needed on the Windows laptop.

## Application deployment and private access

Use the full reviewed Git SHA, not a moving branch. The exact installation commands, environment template, one-origin Nginx proxy, migration order, and rollback procedure are in [Phase 38](PHASE_38_PRIVATE_STAGING_DEPLOYMENT.md). On the host, use separate mode-600 `backend/.env.compose` and `backend/.env.production`; set exact `PUBLIC_ORIGIN=https://APPROVED_HOST`, `APP_ENV=production`, `AUTH_COOKIE_SECURE=true`, `AUTH_REGISTRATION_ENABLED=false`, `CORS_ORIGINS=[]`, a unique PostgreSQL password, and a staging-only Groq key. Do not print these files or put secrets in shell history. Use `docs/staging-nginx.conf.example` with an explicit `allow CIDR;` file and `deny all`, then `sudo nginx -t` before reload. Keep Nginx, Compose, and Docker services set to restart; Compose services use `restart: unless-stopped`, and Uvicorn has a bounded 30-second shutdown grace period.

For a fresh database, enroll only approved testers while the Nginx allowlist is active, then disable registration and restart the backend. Prefer an approved administrative enrollment procedure when available; do not leave registration open. Confirm that existing users can log in after closure. Confirm secure and HttpOnly cookies, CSRF rejection, exact Host/Origin enforcement, noindex headers, and denial from an unapproved IP. Do not widen CORS or bypass authentication for staging.

The Windows tester must install the approved portable build, register its protocol handler locally, enter or launch with the exact HTTPS staging origin, and pair through the existing short-lived single-use code exchange. Verify certificate trust, WSS, explicit system-audio consent, floating widget visibility only after capture starts, pause/stop, and logout. No provider key or password belongs in the launch URI. A packaged self-test does **not** prove this live integration.

## Low-cost backups, monitoring, and recovery

The existing `scripts/staging_backup.sh` creates a restricted PostgreSQL custom-format dump and checksum. Schedule it with a systemd timer at an approved interval and monitor its exit status. Before off-host upload, encrypt the dump locally with an operator-held `age` public recipient key; keep the private recovery key **off the VM**, verify the encrypted object checksum, and then transfer to a private OCI Object Storage bucket within the documented free allowance. Configure the upload tool with a least-privilege service credential in a root-only file; never commit it. Apply a bounded retention policy so backups stay below the free storage limit. OCI [encrypts Object Storage by default](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/encryption.htm); client-side encryption adds protection if the object store or credential is exposed. This workflow cannot be enabled or verified without an approved bucket, credential, and recovery key. The hosted Phase 38 restore test used a separate disposable PostgreSQL database; it does **not** establish off-host recovery.

Use an allowlisted external uptime check for `/api/health/live` and `/api/health/ready`, a local timer to inspect `docker compose ps` and backup age, Docker's rotated logs, and existing bounded diagnostics for WebSocket counts, provider errors, rate limits, and measured translation latency. Never expose private diagnostics, transcripts, audio, pairing codes, cookies, IP addresses, or provider keys in monitoring exports. Alert on failed readiness, unexpected container restarts, backup failure, low disk, or sustained memory growth. A $0 plan must still account for who receives alerts and restores service after OCI idle reclamation.

## Verification matrix

| Check | Status | Evidence or blocker |
| --- | --- | --- |
| Phase 38 AMD64 CI and disposable stack | PASS | Hosted runs linked above; migrations, auth/WSS smoke, and disposable database restore passed. |
| Windows package smoke | PASS | Hosted Phase 38 package run linked above; no real staging pairing or audio verified. |
| ARM64 backend/frontend/PostgreSQL image build and import | PASS | [Hosted run 48525892251](https://github.com/vedddev/Tallkbuddy/actions/runs/48525892251) on commit `866351c`: both image architecture checks, Python imports, Nginx syntax, and PostgreSQL 16.16 runtime passed under QEMU. Native OCI operation remains unverified. |
| OCI Always Free account eligibility and capacity | NOT VERIFIED | No account access or provisioning approval supplied. |
| Real Ubuntu server, DNS, HTTPS/WSS, allowlist, cookies | NOT VERIFIED | No approved host, domain, or certificate supplied. |
| Native helper pairing and live audio | NOT VERIFIED | Requires approved staging origin, Windows tester, capture consent, and separate provider test approval. |
| CPU, RAM, network, latency measurements | NOT VERIFIED | No cloud workload or real translation run. |
| Encrypted off-host backup and restore | NOT VERIFIED | No bucket, key, or disposable cloud database available. |

**Stop point:** no resource purchase, account upgrade, server provisioning, DNS change, public launch, recording, paid provider call, merge, or deployment has been performed.
