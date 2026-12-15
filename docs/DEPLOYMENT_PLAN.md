# Deployment Plan: Phase 10a, pilot

**Date:** 2026-12-15 (first version 2026-12-14) · **Status:** plan only, nothing deployed · **Branch:** `new-frontend`

**Goal:** run UnitRally / Elarion for a small pilot: one or two companies, real tenants, real WhatsApp and voice, staff on the dashboard. Safe, cheap and easy to fix.

**What changed since 14 Dec:**
- VAPI endpoint authentication (C6) is built.
- Dashboard login with roles (P10-1) is built and tested on the dev branch.
- The renewal ID document now depends on the property's country (P10-2).
- The voice live test measured where response time goes: mostly round trips to the database in Singapore. So the plan now says **host in Neon's region** (section 1).

---

## 0. What has to run

What the code runs today (checked in the repo, not from older docs):

| Part | Code | Notes |
|---|---|---|
| **Core API** | `app/server.py` (FastAPI, port 8080) | Dashboard API, approvals, rent, knowledge, `/api/v1/faq/query`, login (`/api/v1/auth/*`). Starts the maintenance MCP helper as a child process (stdio). Can run the job scheduler (`app/jobs/scheduler.py`) when `ENABLE_BACKGROUND_SCHEDULER=true` |
| **WhatsApp webhook** | `input_channels/whatsapp_server.py` (port 8003) | Meta calls `POST /whatsapp/webhook`. Runs the full LangGraph pipeline. Starts its own maintenance MCP helper. Can run the rent scan when `RENT_SCHEDULER_ENABLED=1` |
| **VAPI webhook** | `input_channels/vapi_server.py` (port 8002) | VAPI calls `POST /vapi/chat/completions` (Custom LLM) and `POST /vapi/webhook` (end-of-call report, transfer). **Shared secret required (C6)** |
| **Email** (optional for the pilot) | `input_channels/gmail_service.py` (IMAP poll) or `email_server.py` | Tenants can't be identified by email yet (H8). Recommend **leaving email out of the pilot** |
| **Scheduler worker** | `app/jobs/scheduler.py` + `app/jobs/registry.py` | Jobs: `lease_expiry_scan` (07:00), `renewal_reminder_scan`, `rent_reminder_scan` (08:00), SLA monitor. Today these can start in **two different processes**, which must never both run in production |
| **Dashboard** | `UnitRally_Dashboard_Source` (Vite + React) | `npm run build` gives static files. **Login page with roles (P10-1)**; the dev proxy no longer adds an API key |
| **Database** | Neon Postgres (`DATABASE_URL`), region **ap-southeast-1 (Singapore)** | Already managed. Main = production, dev branch = tests |
| **External APIs** | Groq (LLM), Google Gemini (embeddings), Pinecone (knowledge base), Meta WhatsApp Cloud API, VAPI, Slack webhook | All reached over HTTPS; nothing to host |

**Rough memory need:**
- Each Python process (FastAPI + LangGraph + one MCP child process) is about **350–500 MB**.
- Core API, WhatsApp, VAPI and worker together: **about 1.5–2 GB RAM** and under 1 vCPU on average at pilot traffic.

**Simplification worth doing before deploy (recommended, effort M):**
- Mount the WhatsApp and VAPI webhook routes into the core API, so there is **one web process** (plus one worker) instead of three.
- That halves memory and cost and means one domain and one TLS certificate.
- The separate servers can stay for local use.

**Where to host: next to the database.**
- A voice turn makes about 30 small database round trips. Each one takes about 135 ms from Pakistan to Singapore, and a new connection about 1.6 s.
- Measured on 15 Dec from this PC: a turn takes about **7 s**. About 4.5 s of that is database round trips, 0.8–1.1 s a new connection, and about 1.5 s the LLM.
- In the same region, a round trip takes about 1–2 ms, so the same turn would take about **2–3 s**, nearly all LLM time.
- So the app must run in **Singapore**, or the Neon database must move to the app's region; moving the database is harder.

---

## 1. Hosting options

Prices are from third-party 2026 price guides, checked 2026-12-14 (sources at the end). **Check each provider's own pricing page before buying.** Everything is in USD a month, for the app hosting only. Neon, LLM, WhatsApp and VAPI costs are the same on every option and listed separately below.

All three options have a **Singapore** region (see "Where to host" above).

### Option A: Railway (container platform, usage-based)

| | |
|---|---|
| **How it would look** | One Railway project in the **Singapore** region: `api` service (core API + webhooks, from a Dockerfile), `worker` service (scheduler), `dashboard` static service. Railway gives HTTPS on its domain, and on your own domain via a CNAME |
| **Cost** | Usage is about $10 per GB RAM and $20 per vCPU a month, billed per second. For about 1.5 GB average RAM and 0.3 vCPU average, roughly **$20–25 a month**, covered by the **Pro plan's $20 minimum** plus a little over. Hobby ($5 minimum) would work for a tiny pilot but has lower limits |
| **Effort** | **Low.** Deploy from GitHub on push; environment variables per service in the UI; logs and restarts built in; no server to patch |
| **Downsides** | The bill varies with use (set a usage limit). Platform lock-in is small (it's just Docker) |

### Option B: Render (container platform, fixed instances)

| | |
|---|---|
| **How it would look** | In the **Singapore** region: `api` web service, `worker` background worker, `dashboard` static site (free) |
| **Cost** | Instances: Starter $7 (0.5 CPU, 512 MB), **Standard $25 (1 CPU, 2 GB)**. LangGraph needs more than 512 MB, so: api Standard $25 + worker Standard $25 (or Starter if the worker stays lean) = **$32–50 a month**. Since April 2026 a team workspace (Pro) adds $25 a month; Hobby workspace is $0 for one person |
| **Effort** | **Low.** Same as Railway: deploy from GitHub, managed TLS, logs, health checks |
| **Downsides** | Fixed sizes mean paying for 2 GB even when idle. Costs more than Railway for the same load |

### Option C: A small VPS (Hetzner, Singapore location) with Docker Compose

| | |
|---|---|
| **How it would look** | One Linux server: Docker Compose runs `api`, `worker`, `vapi`/`whatsapp` (or the merged api), and Caddy (automatic HTTPS, serves the dashboard's static files) |
| **Cost** | A 4 vCPU / 8 GB server is about **€7.50–9 a month** in Europe (CX32). Singapore offers fewer plan types and costs somewhat more, so check which plans it has. Add backups (+20%): **≈ $12–20 a month**. Lots of headroom (8 GB) |
| **Effort** | **Medium to high.** You (or I) must set up and maintain: OS updates, firewall, SSH keys, Docker, Caddy, log rotation, restart on crash, uptime checks, disk space. If the server dies at night, nobody restarts it unless monitoring alerts someone |
| **Downsides** | All operations work is ours |

### Comparison

| | Railway | Render | VPS (Hetzner) |
|---|---|---|---|
| Hosting, a month | ~$20–25 | ~$32–50 (+$25 for a team workspace) | ~$12–20 |
| Setup effort | Low (½–1 day) | Low (½–1 day) | Medium (1–2 days) |
| Ongoing effort | Very low | Very low | Weekly checks, patches |
| Singapore region | Yes | Yes | Yes (fewer plan types) |
| HTTPS / domain | Built in | Built in | Caddy (automatic) |
| Deploy on git push | Yes | Yes | Needs a script or GitHub Action |
| Restart on crash | Yes | Yes | Docker `restart: unless-stopped` |
| Scales past the pilot | Yes (raise limits) | Yes (bigger instances) | Manual (bigger server) |

### Recommendation: **Railway (Option A), Pro plan, Singapore region.** For example, a **Railway project `unitrally-pilot`**:
- Services `api` (core API with the WhatsApp and VAPI routes mounted) and `worker` (scheduler only). `dashboard` is a static build at `app.<your-domain>`; the API is at `api.<your-domain>`.
- Neon stays the database. Same region, so a voice turn takes about 2–3 s instead of 7 s.
- **Why:** lowest effort for a small team, cost close to a VPS at pilot scale, no server to look after, and a later move to a VPS stays possible because it is all Docker.
- **When to choose the VPS instead:** if keeping the monthly bill minimal matters more than your time, or if load grows so much that Railway's usage bill passes about $60 a month.

### Other monthly costs (any option)

| Item | Pilot estimate | Notes |
|---|---|---|
| Neon Postgres (Launch, pay as you go) | ~$5–20 | $0.106 per compute-unit-hour, $0.35 per GB-month. Scales to zero when idle; restore history is billed per GB-month |
| Groq LLM (Developer tier, `openai/gpt-oss-120b`) | ~$1–10 | Guides list $0.15 / $0.60 per million input / output tokens; one report says it rose to $0.33 / $0.71 on 3 Dec 2026. Pilot: 50 tenants × 20 messages × ~6k tokens ≈ 6M tokens ≈ $2–5. Developer tier removes the 200k-tokens-a-day limit, which ran out in testing again on 15 Dec (FAQ tests got `RateLimitError`) |
| Fallback LLM | ~$0–5 | Only used when Groq fails |
| Gemini embeddings + Pinecone | ~$0 | Free tiers cover a few companies' documents |
| WhatsApp (Meta) | a few $ | Replies inside the 24-hour window are free. Template messages outside it are billed per message by country (utility rates; see Meta's rate card for Pakistan and the US) |
| VAPI voice | **~$0.063 a minute** measured, plus telephony | 15 Dec test call: VAPI platform fee $0.05/min, Deepgram nova-2 ~$0.011/min, Azure voice ~$0.003/min; our own server is the LLM ($0). A real phone call adds the phone number and per-minute carrier cost. Example: 200 calls × 3 min ≈ $40 + telephony |
| Error monitoring (Sentry) | $0 | Free Developer plan is enough for a pilot |
| Domain | ~$1 (≈$12 a year) | |
| **Total** | **≈ $35–75 a month + voice minutes** | With Railway; most of it is usage that grows with the pilot |

---

## 2. Production checklist

Status today → what to do. **Owner:** *me* = I can do it in the code / config; *you* = needs your account, payment or decision.

### Security and access

| # | Item | Status today | To do | Owner | Effort |
|---|---|---|---|---|---|
| 2.1 | **API authentication** | **Built (P10-1).** Every dashboard API has a role: viewer read-only; coordinator day-to-day; manager money and records; admin settings, payment methods, knowledge base, automations, jobs. Service API keys pass only for workflows, tenant hold and pipeline messages. On in `.env.test` (`ENABLE_API_AUTH=true`); **`.env` still has it off** | Production: `ENABLE_API_AUTH=true`, `ENVIRONMENT=production` (the JWT service then refuses to start without `JWT_SECRET_KEY`); also refuse to start with auth off in production. One `API_KEYS_SERVICE` key for the worker | me | S |
| 2.2 | **Dashboard login** | **Built (P10-1)**, tested against the real backend (12/12 browser checks): login page, logout, change password, lockout after 5 wrong passwords, top bar shows the logged-in user and role. Token in `sessionStorage` (this tab only), 60-minute expiry. Users made with `scripts/create_dashboard_user.py`. Migration 018 (roles; deactivates the two seed users with a published password) is on dev only | Migration 018 on main (your backup + approval). Create the pilot's staff users. Before go-live: tokens that can be revoked (see 4.20) | me (code), you (who gets which role) | S |
| 2.3 | **`VALIDATE_META_SIGNATURE` on** | `true` in `.env.test` (tested: unsigned posts get 403), **`false` in `.env`** | Set `true` in production; refuse to start without `WHATSAPP_APP_SECRET` | me | S |
| 2.4 | **VAPI webhook auth** | **Built (C6).** `X-Vapi-Secret` or `Authorization: Bearer` must match `VAPI_WEBHOOK_SECRET`, else 401; no secret configured → 503 | Production secret in the host's variables and in the production VAPI assistant (credential + server header) | me (code done), you (VAPI) | S |
| 2.5 | **Secrets only on the server** | Secrets live in local `.env` files. The dashboard refuses `VITE_` secrets (build check), and no API key is added by the dev proxy any more | All secrets as host environment variables (Railway variables), never in git or the dashboard build. Rotate everything used during development: WhatsApp token, Groq, Pinecone, Gemini, VAPI key and webhook secret, Slack webhook (it was once logged in plain text, run 5), Gmail app password, JWT secret | you (rotate), me (wire up) | S |
| 2.6 | **HTTPS domain** | ngrok for tests | `api.<domain>` and `app.<domain>` with TLS from the host. Meta callback → `https://api.<domain>/whatsapp/webhook`; VAPI model URL → `https://api.<domain>/vapi`, server URL → `…/vapi/webhook`. CORS: only `https://app.<domain>` | you (buy the domain, DNS), me (config) | S |
| 2.7 | **Outbound allowlist** | Unset means everyone can be messaged | Pilot: set `OUTBOUND_ALLOWLIST` to the pilot tenants' numbers for the first week, then remove it | you (list), me | S |

### Running reliably

| # | Item | Status today | To do | Owner | Effort |
|---|---|---|---|---|---|
| 2.8 | **Docker image** | `docker_compose.yaml` pip-installs packages every start, from `python:3.11-slim` | A real `Dockerfile` (dependencies baked in from `requirements.txt`, non-root user, `/health` check); the same image for api and worker with different start commands | me | S |
| 2.9 | **Scheduler worker** | Jobs can start inside the core API (`ENABLE_BACKGROUND_SCHEDULER`) **and** the rent scan inside the WhatsApp server (`RENT_SCHEDULER_ENABLED`). Two copies would send duplicate reminders | One `worker` entry point that runs `app/jobs/scheduler.py` (all jobs, company time zones). Every web process starts with schedulers **off**. Add a database lock (`pg_try_advisory_lock`) so a second worker can never run the same job | me | S–M |
| 2.10 | **Merge webhook servers into the core API** | Three web processes | Mount the WhatsApp and VAPI routers in `app/server.py` (see section 0) | me | M |
| 2.11 | **Error monitoring** | Prometheus `/metrics` exists (admin only); no error tracking | Sentry (free) in api + worker: unhandled exceptions, failed jobs, pipeline failures (`WORKFLOW_ERROR`). Uptime check on `/health` every minute (Better Stack or UptimeRobot, free) alerting Slack | you (accounts), me (code) | S |
| 2.12 | **Database backups** | Neon main; backup branches made by hand before migrations | Neon paid plan with restore history (point-in-time restore) + a nightly `pg_dump` from the worker to cheap object storage (Cloudflare R2 / Backblaze B2), kept 30 days. Test one restore to a branch before the pilot | you (plan, storage account), me (job) | S |
| 2.13 | **Groq paid tier + fallback LLM** | Free tier (200k tokens a day; ran out during tests on 14 and 15 Dec). LLM clients are now created once and reused (P7-5); every call is still `ChatGroq` | Move Groq to the Developer tier. Add a fallback model with LangChain `.with_fallbacks()` in one place (`app/utils/llm_cache.py` / `get_llm()`), e.g. Gemini Flash (the Google key is already used for embeddings), or Groq's smaller model as a first fallback. Timeouts + one retry. Test by forcing a Groq error | you (billing), me (code) | S |
| 2.14 | **Per-company usage tracking** | Not built | New table `usage_events` (company_id, kind, quantity, unit, cost estimate, at). Record: **LLM tokens** from every call's `usage_metadata` (LangChain callback, tagged with the tenant's company); **VAPI call minutes and cost** from the end-of-call report we already receive (`/vapi/webhook`: `cost`, `costBreakdown`, start/end times); **WhatsApp** each template and free-text send (from `send_whatsapp`), plus Meta's `pricing` / billable flags from the status webhooks we already log. Dashboard: a usage card per company per month; Slack alert when a company passes a monthly cap | me | M |
| 2.15 | **Logs** | Console logs | JSON logs with request id and company id; no secrets or full message bodies at INFO (the Slack-URL leak was fixed in P4-0; keep a test for it) | me | S |
| 2.16 | **Migrations on main** | 017 (knowledge + listings) and **018 (dashboard roles)** are on dev only | Apply both to main after your Neon backup and go-ahead | you (backup + approval), me | S |
| 2.17 | **Voice latency** | About 7 s a turn from this PC; a spoken filler at 1.5 s covers it. Fixed so far: an event-loop stall of 1.2–1.6 s per turn (P7-5), repeated VAPI requests running the pipeline twice (P7-7), and fillers held back by VAPI (P7-7) | 1. Host in Singapore (section 1): about 2–3 s. 2. Don't wait for conversation logging before replying (it opens a new database connection, 0.8–1.1 s). 3. Use the connection pool for the remaining one-off connections. 4. Keep measuring: `[VAPI TIMING]` log lines and `GET /vapi/timings`; target first words under 2 s and full answer under 4 s | me | S–M |

---

## 3. Who does what

### You (accounts, money, decisions)

1. **Hosting account:** create a Railway account (Pro plan, billing card), choose the **Singapore** region, and invite me via a GitHub-connected project if you want me to set it up. Set a usage limit.
2. **Domain:** buy one (e.g. on Cloudflare or Namecheap) and give me DNS access or add the records I list.
3. **Meta / WhatsApp production number:**
   - Complete **Business Verification** in Meta Business Manager and add a **real phone number** to the production WhatsApp Business Account. The test number can only message 5 recipients.
   - Set the display name.
   - Create and get **approved** the 5 templates **in that account**: `lease_renewal_reminder`, `lease_renewal_update`, `rent_due_reminder`, `rent_overdue_reminder`, `rent_payment_update`.
   - Add a payment method for template messages.
   - Give the System User token access to that account.
4. **Groq:** upgrade to the Developer tier (billing). Decide on the fallback provider (I recommend Gemini Flash: same Google account as embeddings).
5. **VAPI:**
   - add billing;
   - get a production phone number (or import a Twilio number if callers need international calling);
   - decide the on-call number for emergency transfers (`ON_CALL_PHONE`).
6. **Neon:** stay on or move to a paid plan with restore history; make the backup branch before each main migration (as before).
7. **Sentry and uptime monitor:** create free accounts (or let me use yours), and say which Slack channel gets alerts.
8. **Secrets:** rotate the keys listed in 2.5 and paste the new values into Railway variables yourself; I never need to see them.
9. **Dashboard accounts:**
   - change the dev admin's password (avatar menu → Change password), then delete the login file;
   - for the pilot, tell me who gets which role (admin / manager / coordinator / viewer).
10. **Pilot decisions:**
    - which company and tenants;
    - the pilot companies' real policy documents for the Knowledge base;
    - whether email is in the pilot (I recommend not yet);
    - the first-week allowlist.
11. **Legal / tenant consent:** tenants agree to WhatsApp messages and call recording (VAPI), with a short privacy notice. Only you can decide this; it matters for Meta's policy too.

### Me (code and config, after your go-ahead)

1. The code changes in section 2:
   - production start checks (auth on, Meta signature, secrets present);
   - Dockerfile;
   - one worker + lock;
   - webhook merge;
   - Sentry;
   - LLM fallback;
   - usage tracking;
   - backup job;
   - JSON logs;
   - voice latency (2.17);
   - the open items in section 4.

   Each change gets an ID, a regression test and its own commit, as before.
2. Railway setup files (service config, health checks, start commands), staging first.
3. A **staging deploy** against the Neon **dev** branch, re-running the Phase 6 scenario run, the live WhatsApp tests and a VAPI call before anything touches main.
4. A runbook in `docs/operations/`: deploy, rollback, rotate a secret, restore the database, add a dashboard user, turn off sending in an emergency (`OUTBOUND_ALLOWLIST`).
5. Migrations 017 and 018 on main (after your backup + approval), staff users, seed the pilot company.

---

## 4. Open items to fix before a pilot

Collected from runs 2–9, the live tests (`docs/reports/latest.md`, `docs/reports/workflow_status.md`) and the voice test of 15 Dec. **Must** = blocks a pilot, **Should** = fix soon, **Later** = not needed for a pilot.

### Still open

| # | Item | Where it came from | Priority |
|---|---|---|---|
| 4.2 | **Templates**: the 5 templates approved in the production account; then one real template send outside the 24-hour window (renewal, rent due, rent update) | Live test | **Must** |
| 4.4 | **Meta signature check off in `.env`** | Run 5 / live test | **Must** (config) |
| 4.6 | **One scheduler only** (jobs in two processes today) | This plan | **Must** |
| 4.7 | **Migrations 017 and 018 on main** + the pilot company's real documents (C-DEFAULT has none, so every policy question is handed off) | Phase 6, P10-1 | **Must** |
| 4.8 | **Groq paid tier + fallback**: the free tier allows only **100 requests a day** for `openai/gpt-oss-120b` (15 Dec: 7 live-LLM tests failed with 429; a voice turn uses 2–3 requests) | Run 9, 15 Dec | **Must** |
| 4.17 | **Rotate the Slack webhook** that was once written to the log | Run 5 | **Must** (part of 2.5) |
| 4.18 | **Identity by unit number:** an unknown caller or email sender who says "Unit 204" is treated as that unit's tenant. It's exact-match now (P7-6 removed the substring match), but there's still no second check. For voice without caller ID, ask for name + unit and require both to match before showing tenant data or acting for them | Voice test 15 Dec | **Must** |
| 4.19 | **"Yes" accepted as a name:** if the bot asks for a missing detail and the reply can't be extracted, the anti-loop guard takes the reply as the answer, so "Yes." became the tenant name (`validation_node`). Re-ask once for name / unit replies that are yes, no or filler | Voice replay 15 Dec | **Must** |
| 4.20 | **Login tokens can't be revoked early:** a 60-minute JWT stays valid after logout, password change or deactivation (`/me` refuses a deactivated user, other routes don't). Add a per-user token version checked on each request (cached), and an admin page to add, deactivate and change roles of users | P10-1 | Should (before more than a few staff accounts) |
| 4.21 | **Voice retest** in a quiet place: leak, gas emergency, rent, FAQ, "talk to a person", then a real phone call from +923710151072 (needs a VAPI phone number) | Voice test 15 Dec | **Must** |
| 4.9 | **Documents can't be received in chat.** WhatsApp ignores images / PDFs; the renewal flow says so honestly. For the pilot, staff collect documents another way | Workflow 4 | Should (document the manual step) |
| 4.10 | **Greeting shows the unit ID** ("unit U-TEST-01"), not the unit number | Run 9 Q14 | Should |
| 4.14 | **Maintenance:** no vendor-side completion or photo / invoice capture; SLA monitor needs the worker (4.6) | Workflow 2 | Should (SLA via worker); rest later |
| 4.15 | **FAQ / email re-runs**: Phase 6 scenarios ran on WhatsApp only (voice now partly tested) | Run 9 | Should (re-run on staging) |
| 4.22 | **`lookup_property` still matches units by substring** (same pattern P7-6 removed from the tenant lookup). It's only called with a resolved unit id today, but should match exactly | P7-6 | Should |
| 4.23 | **Login lockout is per process and in memory** (5 wrong passwords → 15 min). With several web processes or a restart it resets. Move it to the database or Redis if more than one web process runs | P10-1 | Later (one web process after 2.10) |
| 4.24 | **Flaky test** `test_vendor_ranking.py::test_assign_vendor_for_test_properties_on_dev_branch` fails in the full suite, passes alone (shares dev data) | 15 Dec suite | Later |
| 4.11 | **P6-14:** `whatsapp_server.py`'s own `__main__` uses the wrong event loop on Windows. Not a problem on Linux hosting; matters for local runs | Live test | Later (moot if 2.10 is done) |
| 4.12 | **Same MCP clean-up as P6-13** for `email_server.py`, `gmail_service.py`, `elarion_cli.py` | Live test | Later |
| 4.13 | **Email identity (H8)** and the Gmail password (C5): tenants can't be recognised by email | Runs 2–3 | Later (email out of the pilot) |
| 4.16 | **Search memory reuse** (12 h): by design; confirm you're happy with it | Run 9 Q24 | Decision |

### Done since the first version (14 Dec)

| # | Item | Fixed by |
|---|---|---|
| 4.1 | Renewal ID document was Pakistan-only ("Government CNIC / National ID Copy") | **P10-2**: PK → CNIC; US/UK → driver's license, passport or government ID; other / unknown → government-issued photo ID |
| 4.3 | VAPI webhook had no auth | **C6** |
| 4.5 | Dashboard had no login; API open | **P10-1** (on in `.env.test`; production setting in 2.1) |
| — | Voice: event-loop stall, repeated requests, held-back filler, interruptions by noise, wrong tenant from a stray letter | **P7-5, P7-6, P7-7** + assistant settings (2 words needed to interrupt, denoising, "are you still there?") |

---

## 5. Suggested order

1. **You:** Railway account (Singapore), domain, Groq upgrade, Meta business verification and production number, templates submitted (these take the longest; start now). Change the dev admin password.
2. **Me:** must-fix code (4.18, 4.19, 4.6, 2.1 and 2.3 start checks, 2.8–2.10, 2.13), each with tests.
3. **You (quiet room):** the voice retest (4.21).
4. **Me:** Sentry, usage tracking, backup job, logs, voice latency (2.11, 2.12, 2.14, 2.15, 2.17).
5. **Staging** on Railway against the Neon dev branch: full scenario run + live WhatsApp test with the allowlist, then a VAPI call.
6. **You:** Neon backup → **me:** migrations 017 and 018 on main; seed the pilot company, staff users, documents.
7. **Pilot go-live** with the allowlist for one week, daily check of Sentry, usage and Slack; then remove the allowlist.

---

## Sources (pricing, checked 2026-12-14; VAPI costs measured 2026-12-15)

- Railway: [beam.cloud](https://www.beam.cloud/blog/railway-pricing), [budgetforge.dev](https://www.budgetforge.dev/tools/railway-pricing-2026), [justinmckelvey.com](https://justinmckelvey.com/blog/railway-pricing)
- Render: [makerkit.dev](https://makerkit.dev/pricing-calculator/render), [expresstech.io](https://expresstech.io/render-pricing/), [kuberns.com](https://kuberns.com/blogs/render-pricing/)
- Hetzner: [hetzner.com (2024 launch prices)](https://www.hetzner.com/news/new-cx-plans/), [comparedge.com](https://comparedge.com/pricing/hetzner-pricing), [deployhandbook.com](https://deployhandbook.com/pricing/hetzner)
- Groq: [enkitools.com](https://enkitools.com/tools/groq), [aistrikeforce.com](https://aistrikeforce.com/groq-api-pricing), [cloudzero.com](https://www.cloudzero.com/blog/groq-pricing/)
- Neon: [fastero.com](https://fastero.com/blog/neon-pricing), [makerkit.dev](https://makerkit.dev/pricing-calculator/neon), [justinmckelvey.com](https://justinmckelvey.com/blog/neon-pricing)
- VAPI: [vapi.ai/pricing](https://vapi.ai/pricing) (platform fee); per-call costs from VAPI's call records (`costBreakdown`) for the 15 Dec test call
