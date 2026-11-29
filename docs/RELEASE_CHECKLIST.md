# Release evidence checklist

`PASS` means evidence exists. `NOT VERIFIED` is a release blocker, not an assumption of success.

| Gate | Status | Evidence needed or collected |
| --- | --- | --- |
| Production settings reject unsafe origins/cookies/URLs | PASS (automated) | Backend production settings tests. |
| Host and wildcard CORS rejection | PASS (automated) | Phase 28 regression tests. |
| Session, CSRF, ownership, and WebSocket checks | PASS (automated) | Backend suite; repeat on hosted CI. |
| Backend/frontend/desktop regression suites | NOT VERIFIED for release artifact | Local results in Phase 28 report; hosted CI pending. |
| Docker build and Compose health | NOT VERIFIED | Docker unavailable locally; hosted build and staging run required. |
| HTTPS/WSS and secure cookies on public origin | NOT VERIFIED | Inspect deployed browser network and proxy logs. |
| Disposable PostgreSQL migration, backup, restore | NOT VERIFIED | Dedicated DB, revision, backup and restore evidence. |
| Real microphone English→Hindi/Marathi captions and speech | NOT VERIFIED | Real browser/device/provider test. |
| Real browser-tab audio and Google Meet listener | NOT VERIFIED | Explicit capture permission and local playback verification. No broadcast claim. |
| Automatic source detection and glossary in live speech | NOT VERIFIED | Real phrases in both target languages. |
| Hindi/Marathi PDF rendering | NOT VERIFIED | Inspect downloaded PDF with Devanagari text. |
| Provider timeout, rate-limit, and outage recovery | NOT VERIFIED | Staging fault injection without production data. |
| Stop, logout, disconnection, and 10-minute cleanup | NOT VERIFIED | Browser resource and network inspection. |
| Real p50/p95 caption and playback latency | NOT VERIFIED | At least 30 valid phrases per language pair where practical. |
| Current Python/npm vulnerability advisories | NOT VERIFIED | Hosted live dependency audits; local Python advisory API blocked. |
| External penetration/security review | NOT VERIFIED | Reviewed threat model and targeted testing. |

## Manual real-world procedure

Use a disposable account, staging database, Chromium browser, real microphone, and a tab with permitted spoken audio. Verify physical microphone permission denial and grant, actual input level, English→Hindi and English→Marathi captions and audible speech, automatic source detection, browser-tab capture, headphones/feedback suppression, pause/resume/stop, device removal, network loss/recovery, logout, 10-minute repeated phrases, summaries and Q&A accuracy, transcript/report exports, and desktop bridge routing only if separately opted in. Record browser/OS/device, provider mode, phrase count, errors, and measured p50/p95; never substitute mocked results.

**Decision: NOT READY for production** until the unverified release gates are passed with evidence.
