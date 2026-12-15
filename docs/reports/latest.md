# Test Report: Elarion / UnitRally (2026-12-15, run 10: Phase 7 voice, Phase 10a pilot prep)

**Previous report:** run 9 (Phase 6, tenant support & FAQ, plus the live template tests) is in [run9_2026-12-13.md](run9_2026-12-13.md).

## Summary

- **Voice (VAPI) on the dev branch:**
  - The endpoint is authenticated (C6) and speaks VAPI's current Custom LLM format.
  - Replies are rewritten for speech.
  - Emergencies can transfer the call, and changes made on a call are summarised on WhatsApp.
- **Live call 1 (leak) failed.** I found and fixed the causes (P7-5 … P7-7 plus assistant settings), and a replay through ngrok passes. The other four browser calls and the real phone call have **not been run yet** (noisy office); they're waiting for a quiet retest.
- **Pilot prep (Phase 10a):**
  - dashboard login with four roles (P10-1);
  - country-specific renewal ID document (P10-2);
  - VAPI cost check;
  - `docs/DEPLOYMENT_PLAN.md` updated.
- **Tests:** 851 passed, 2 skipped, 8 failed. 7 of the failures are live-LLM tests that hit Groq's free-tier daily limit; 1 is the intermittent vendor test. Dashboard browser checks: login against the real backend 12/12, rent, knowledge and Ask pages pass.

## Commits

| Commit | ID | What |
|---|---|---|
| `fbedac68`, `836dd6a9`, `c80bafa2` | P7-2 | Voice replies rewritten for speech: no markdown, lists cut to 3, amounts, dates, phone numbers and ticket numbers read naturally; sentences don't split after "e.g."; the PKR check allows the formatter |
| `c1a39aec` | P7-4 | WhatsApp summary after a call that created or changed a ticket, rent claim or renewal (once per call; allowlisted numbers only on dev) |
| `5cc8b496` | C6, P7-1, P7-3 | `/vapi/*` needs the shared secret (`Authorization: Bearer` or `X-Vapi-Secret`), else 401; VAPI's current streaming format, one sentence per chunk, spoken filler when slow, per-turn timing; emergency transfer to `ON_CALL_PHONE` when set |
| `092e638e` | P7-5 | LLM clients are reused: building one per call blocked the server for 1.2–1.6 s, so even the filler was late |
| `7c51598c` | P7-6 | "Uh, there is a leak" was read as unit "h" and matched to tenant T-101; a unit now needs a digit and must match exactly |
| `9a0cb011` | P7-7 | Repeated VAPI requests reuse the answer already being worked on; one call's turns run one after another; fillers are long enough for VAPI to speak them at once |
| `a3cd1883`, `16ff2e0b` | P10-1 | Dashboard login, logout, change password, four roles on every API, migration 018, user script; route tests sign in for every guard |
| `1df1366f` | P10-2 | Renewal ID document by country |
| (this commit) | docs | This report and `docs/DEPLOYMENT_PLAN.md` |

## Voice (VAPI) live test

### Setup (VAPI company account, via the API)

- **Assistant:** "Elarion DEV (custom LLM)", ID `4aa0e1cf-…`.
  - Custom LLM URL `https://pueblo-stellar-creme.ngrok-free.dev/vapi`; webhook `…/vapi/webhook`.
  - Secret held as a custom-LLM credential and an `X-Vapi-Secret` header. It's kept in `.env.test` only and was never printed.
- **Voice / transcriber:** Azure en-US-JennyNeural / Deepgram nova-2, English. Max call 3 minutes.
- **Settings added after call 1:**
  - interrupting the bot needs 2 transcribed words;
  - background speech denoising on;
  - "Are you still there?" after 10 s of silence (at most twice), silence timeout 30 s;
  - slightly longer end-of-speech wait (0.6 s; 0.5 s after punctuation).
- **No transfer tool yet:** `ON_CALL_PHONE` is not set, so a gas emergency keeps the "team will call you back" reply.

### Results

| Call | What you heard | Delay (server) | Database | Slack | Result |
|---|---|---|---|---|---|
| Try 1 (browser) | Nothing: VAPI got no microphone audio and ended at once | — | nothing | — | Not a test (browser microphone) |
| **(a)1 Leak** (browser, 1.8 min, $0.11) | Greeting. After "there is a water leaking in my kitchen sink": **34 s of silence**. After you said "Hello?": "Sorry, I need a clear answer to that one. May our technician enter…" (a question you never heard). After "Yes": **"One moment", then silence** until VAPI hung up | 17.9 s, 10.3 s, 7.0 s (VAPI's own average turn: 13 s) | No ticket, no escalation. In the call's state the caller was wrongly matched to tenant T-101 ("h") | none | **FAIL** (fixed, needs retest) |
| (a)2 Gas emergency | — | — | — | — | Not run yet |
| (a)3 Rent question | — | — | — | — | Not run yet |
| (a)4 FAQ question | — | — | — | — | Not run yet |
| (a)5 "Talk to a person" | — | — | — | — | Not run yet |
| (b) Phone call, +923710151072 | — | — | — | — | Not run yet (needs a VAPI phone number; the company account has two) |

### Why call 1 failed (server log + VAPI's call log)

1. **The reply was cut off by noise, not lost.** VAPI's log shows our full reply arriving at 74.2 s and speech starting at 74.6 s. At 75.4 s VAPI detected "user started speaking" (office noise or the speaker's echo), stopped the voice and dropped the rest. No words were transcribed, so no new turn started and the call sat silent until the timeout. The same happened at 41.2 s. **Fix:** interrupting now needs 2 transcribed words; denoising on; an idle prompt instead of silence.
2. **The filler was held back.** VAPI only voices text once it has 30 characters (`chunkPlan.minCharacters`), so "One moment." (12) waited for the whole answer. **Fix (P7-7):** fillers are now 38–45 characters.
3. **VAPI sent the first turn three times:** early on "Hi. Uh,", again for the full sentence, and again with "Hello?" added because nothing had been heard. Each copy ran the pipeline, two at once on the same conversation, so the leak description was taken as the answer to "may our technician enter?". **Fix (P7-7):** a repeat reuses the answer already being worked on; turns of one call run one after another; VAPI waits slightly longer before deciding the caller has finished.
4. **The server stalled:** building a new Groq client for every LLM call loaded SSL certificates and blocked the server for 1.2–1.6 s each time. **Fix (P7-5).**
5. **Wrong tenant:** "Uh" + "h" was read as "unit h", and the unit lookup's substring match turned "h" into "House 12". **Fix (P7-6).**

### Replay through ngrok after the fixes (VAPI-format requests, same pattern as call 1)

| Step | Result |
|---|---|
| "Hi. Uh," cut off after 0.9 s, as VAPI does | Pipeline ran, nothing sent |
| Full sentence | Filler at 3.1 s (1.5 s at the server; the rest is the network from here to ngrok), answer "Could you please provide your full name?" (unknown caller; no false tenant) |
| Same text + "Hello?", same message count | **Reused** the previous answer, no second pipeline run (log: `repeated request … reusing`) |
| "Yes." as the next turn | Full answer in 6.9 s ("Could you please confirm your property or unit number?") |

VAPI's own interruption handling can't be replayed from here; only the quiet retest confirms that part.

**Found in the replay:** "Yes." was accepted as the caller's name (the anti-loop guard). This predates the voice work and is open item 4.19 in the deployment plan.

### Response time

- **About 7 s a turn** from this PC: roughly 30 database round trips to Neon in Singapore (about 135 ms each), one new connection (0.8–1.1 s) and the LLM (about 1.5 s).
- Hosted in Singapore, the same turn would take about 2–3 s. The deployment plan now recommends that region (item 2.17).

### VAPI cost check (read only, from VAPI's call records)

| Call | Minutes | Total | Platform (VAPI) | STT (Deepgram nova-2) | TTS (Azure) | LLM | Transport |
|---|---|---|---|---|---|---|---|
| Leak call | 1.76 | **$0.111** | $0.088 ($0.050/min) | $0.018 (~$0.011/min) | $0.005 (337 characters) | $0 (our server) | $0 (browser) |
| No-audio try | 0.01 | $0.003 | $0 | $0.003 | $0 | $0 | $0 |

- **Per minute:** about **$0.063**. The platform fee is about 80% of it, so a different voice or transcriber saves very little.
- **Cheaper testing, recommended:**
  - Keep the 3-minute cap and the 30 s silence timeout; the idle prompt now ends a stuck call.
  - Test the server with request replays through ngrok first (free, as done today), and use real calls only to confirm.
  - Use browser calls, which have no telephony charge, for scenario tests; use the phone number only for the caller-ID test.
- **Groq:** billed separately for our own LLM calls.

## Dashboard login and roles (P10-1)

- **Roles:** admin > manager > coordinator > viewer; each includes the ones below it. The old `read_only` role counts as viewer.
  - **Viewer:** every GET, nothing else.
  - **Coordinator:** maintenance tickets, escalations, maintenance and escalation approvals, conversation review, Ask UnitRally.
  - **Manager:** renewal decisions, rent claim decisions, mark paid, hold, properties, tenants, running workflows.
  - **Admin only:** rent settings and payment methods, knowledge base upload / delete, automations, job runs, dead-letter queue, metrics.
  - **Service API keys:** pass only for workflows, tenant holds and pipeline messages. `/pipeline/message` was open before; now it needs admin or a service key. A login token can't claim the service role.
  - A test walks every route of the app and fails if a write route has no role, or the wrong one.
- **Login:** wrong passwords lock that email for 15 minutes after 5 tries; inactive users are refused; logins and logouts are written to the audit log.
- **Passwords:** change your own password (at least 12 characters) from the avatar menu.
- **Dashboard:**
  - the login page comes first;
  - the top bar shows the logged-in user's name and role, with Change password and Log out;
  - any 401 returns to the login page;
  - the token lasts for the browser tab, 60 minutes.
  - The dev proxy no longer adds an API key.
- **Database:** migration 018 (role check, `name`, `last_login_at`) is **on dev only**. It also deactivated the two users seeded by migration 007, whose password hash is published in the repo.
- **Dev admin:** `admin@elarion.local`, created with `scripts/create_dashboard_user.py`. Its login is in `C:\Users\ali\Documents\elarion_dev_admin_login.txt` (outside the repo; never printed). **Change the password after your first login, then delete the file.**
- **`.env.test`:** `ENABLE_API_AUTH=true`, so the dev dashboard needs a login. The test suite forces it off in `conftest.py`, and tests that need it on switch it on themselves.
- **Checked:**
  - `tests/test_dashboard_auth.py` (18 tests);
  - `e2e/login.check.cjs` against the real core API on dev, 12/12: login page first, wrong password refused, avatar "Dev Admin" with role Admin, data loads, still logged in after reload, API 401 without a token and 200 with it, logout returns to login and drops the token.

## Renewal ID document by country (P10-2)

| Property country | Asked for |
|---|---|
| PK | CNIC copy (front and back) |
| US, UK (any spelling: USA, United States, UK, England…) | Driver's license, passport or government ID |
| Any other or unknown | Government-issued photo ID |

- **Where it applies:** the missing-documents request and the manager-approval message. The lease and the renewal request now carry `properties.country`, as the emergency number does.
- **Documents already on file:** the stored type stays `cnic_copy`, so they still count.
- **Tests:** `tests/test_id_document_by_country.py`.

## Test results

- **Full backend suite:** 851 passed, 2 skipped, **8 failed**:
  - **7 live-LLM tests:** `test_faq_api` (2), `test_faq_grounded` (4) and `test_property_search_context` (1). Each fails with Groq `429 RateLimitError`: "requests per day (RPD): Limit 100, Used 100" for `openai/gpt-oss-120b` on the free tier. They call the real LLM; nothing in today's changes touches them, and `test_faq_api` failed the same way on HEAD earlier. They need the Groq quota (it resets daily) or the paid tier (open item 4.8).
  - **1 intermittent:** `test_vendor_ranking.py::test_assign_vendor_for_test_properties_on_dev_branch` passes alone (all 9 in the file); it shares dev data (open item 4.24).
- **Groq's limit also affects the voice retest:** each voice turn makes 2–3 LLM requests, so the free tier's 100 requests a day allow only about 30–40 turns a day. Run the retest early in the day, or after the Groq upgrade.
- **Dashboard:** `tsc` clean; browser checks: login (real backend) 12/12; rent page, knowledge page and Ask panel pass (with `/auth/me` mocked).

## Dev database changes (dev branch only)

- Migration 018 applied.
- Users USR-ADMIN1 / USR-MGR1 deactivated (published seed password).
- USR-C06441A3 `admin@elarion.local` (admin) created.
- From test turns:
  - escalation #247 (FAQ handoff, my signed test question; one real Slack alert);
  - conversation state for a few test call ids (`vapi-dev-session`, `probe-*`, `sim-*`).
- Call 1 created no ticket or escalation.

## Open items

See `docs/DEPLOYMENT_PLAN.md` section 4. New from this run:
- **4.18:** identity by unit number has no second check.
- **4.19:** "Yes" accepted as a name.
- **4.20:** login tokens can't be revoked early, and there's no user-admin page.
- **4.21:** the voice retest.
- **4.22:** `lookup_property` still matches by substring.
- **4.23:** login lockout is per process.
- **4.24:** a flaky vendor test.

## Next

- **You, in a quiet place:** the voice retest, (a)1–5 and (b). Tell me when, and I'll start the server and ngrok again.
- **You:** change the dev admin password (avatar menu → Change password), then delete the login file.
- **Me, after your go-ahead:** must-fix items 4.18 and 4.19, then the deployment plan's order (section 5).
