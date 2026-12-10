# Test Report: Elarion / UnitRally (2026-12-09, run 3, after Step 1 fixes)

**What was tested:** Level 1 (automated tests) and the Level 2 rerun the Step 1 plan asked for: format checks F1–F10 plus the WhatsApp and VAPI scenarios 1–7. The rerun also added one check: an explicit request for a person (scenario 8).

**Environment:** the **Neon dev branch** from `langgraph_agent/.env.test`, with every outbound send intercepted.

**Previous report:** run 2 (2026-12-08) is kept, unchanged, in [run2_2026-12-08.md](run2_2026-12-08.md).

**Step 1 commits** on branch `new-frontend`, one per fix, each with a regression test:

| Commit | Fix |
|---|---|
| `a2622027` | C1: MCP subprocesses get the full environment |
| `d548d1c6` | C2: phone numbers normalized to E.164 (+ migration 013) |
| `aed01d64` | H5: VAPI caller identified by `call.customer.number` |
| `be8aec86` | C4 + H6: escalations from the department result (+ migration 014) |
| `57022d40` | C3: every escalation alerts a person |
| `a66c1f9b` | H7: department failure → logged turn, safe reply, hand-off |
| `027ea2a8` | M4 + M5 + M6: tenant on conversations, full-length ids, real intent |
| `9cb96574` | M5: pipeline API tests updated to the new contract |
| `3cd2b2ec` | H1: property-search MCP server starts (pinned mcp, no fastmcp) |

## Summary

| Area | Run 2 (2026-12-08) | Run 3 (now) |
|---|---|---|
| Level 1: `langgraph_agent/tests` | 192 passed, 1 failed, 2 skipped | **254 passed**, 1 failed (H10, unchanged), 2 skipped. 62 new regression tests |
| Level 1: root `tests/` | 27 passed, 2 failed, 1 file cannot import | **35 passed**, 1 failed (M8, unchanged). `test_mcp_server.py` imports and passes (H1); the FAQ test passes (H7) |
| Format checks (F1–F10, plus F5b) | 2 PASS / 8 FAIL | **9 PASS / 2 FAIL**. Only the email checks fail (H8, not in Step 1) |
| WhatsApp scenarios (1–7c, plus 8) | 4 PASS / 1 partial / 4 FAIL | **5 PASS / 2 partial / 3 FAIL** |
| VAPI scenarios (1–7c) | 3 PASS / 5 FAIL / 1 not run | **4 PASS / 2 partial / 3 FAIL** |
| **Total rerun rows (30)** | — | **18 PASS, 4 partial, 8 FAIL** |
| Outbound sends | 12 WhatsApp, 0 alerts | **16 WhatsApp + 5 team alerts, all intercepted.** Nothing left the machine. 2 more WhatsApp sends from the Level 1 test `test_renewal_reminder` were also intercepted (H10) |
| Main database | One connection opened in run 2 while testing the guard, no query | **Not touched.** 0 `BLOCKED` events in any harness log. The MCP subprocesses now receive the dev environment from the app itself (C1) |

Every remaining FAIL comes from a bug outside Step 1:
- H2: rent reads SQLite.
- H3: no vendor match.
- H4: renewal claims an action that didn't happen.
- FAQ keys missing in `.env.test`.
- H8: no email identity.
- N1 (new): leasing / property search loses context after the first turn.

**Migrations 013 and 014:** applied to the dev branch, and to **main** on 2026-12-09 after the backup branch `backup-before-013` was created (see "Migrations").

---

## Test setup and safety

**Database**
- `.env.test` host check passed: dev host ≠ main host.
- Every test process loads `.env.test` first and patches psycopg so any connection to the main endpoint raises `BLOCKED`. Paths covered: `psycopg.connect`, `Connection.connect`, `AsyncConnection.connect`, used by the pool.
- The harness still launches MCP servers through `mcp_wrap.py`, which installs the same guard and interceptor inside each subprocess. The environment passed is now **the app's own** (`StdioServerParameters.env` from the fixed clients), not a harness override.

**Outbound sends**
- `intercept.py` records and fakes every outbound HTTP call (requests / httpx), SMTP, Resend and IMAP.
- Only `api.groq.com` (the LLM) is let through.
- `TEAM_ALERT_WEBHOOK_URL` was set to `https://team-alerts.test.invalid/hook` in the harness, so alerts are captured. **It is empty in both `.env` and `.env.test`**: real alerts need a real Slack/Teams webhook URL there.

**Test data used**
- T-TEST-01 Test Tenant One, `+923710151072`, unit U-TEST-01 (T1-101), property P-TEST-01, lease L-TEST-01.
- T-TEST-02 Test Tenant Two, `+923119051194`, unit U-TEST-02 (T2-202), property P-TEST-02, lease L-TEST-02.

**Change to run-1/2 data:** run 2's two open test tickets (TKT-c9db63e3, TKT-b1604922) were set to `CLOSED` before the rerun. Otherwise every new leak would have been rejected as a duplicate.

**How each channel was driven**
- **WhatsApp:** Meta-shaped payloads posted to the real `POST /whatsapp/webhook`, with Meta's real `from` format (`923710151072`, no `+`).
- **VAPI:** the real `POST /vapi/chat/completions`, with `call.customer.number`. Every scenario is a new call id.
- **Format checks F7/F8:** `pipeline.handle_request_detailed`, the same function `/api/v1/pipeline/message` uses.
- **Follow-up answers:** the harness's follow-up answering was corrected. Run 2 answered "Unit T1-101" to the permission and pets questions.

---

## Level 1: Automated tests (dev branch, guarded)

| Suite / file | Result | Notes |
|---|---|---|
| `langgraph_agent/tests` (all) | 254 passed, 1 failed, 2 skipped | |
| New: `test_mcp_env.py` (C1) | 5 pass | Includes a subprocess check that `mcp_server` loads **no** `.env` key when launched by the app, and fails loudly without `DATABASE_URL` |
| New: `test_phone_normalization.py` (C2) | 24 pass | 8 input formats; non-phones; repository write normalization; live `lookup_tenant` on the dev branch for 6 formats + Tenant Two + unknown |
| New: `test_vapi_caller.py` (H5) | 4 pass | Caller number → user_id; call id → thread key; withheld number falls back to the call id |
| New: `test_escalations.py` (C4/H6) | 19 pass | Hand-off phrases; rules engine; departments set structured escalations; plain "leak" text creates none. Live dev-branch row with T-TEST-01 / L-TEST-01 / P-TEST-01, an unknown-sender row with null tenant, an audit row; the test cleans up after itself |
| New: `test_escalation_alerts.py` (C3) | 5 pass | Alert text and priority; unknown sender; alert still sent when the DB write fails; LOGGED_ONLY without URL; renewal escalation alerts |
| New: `test_pipeline_failures.py` (H7) | 2 pass | Crash → logged turn + safe reply + WORKFLOW_ERROR escalation; FAQ failure → graceful reply + FAQ_HANDOFF |
| New: `test_conversation_records.py` (M4/M5/M6) | 7 pass | Ids stable across formats, 20,000 numbers with no collision; tenant on the conversation; real intent from the API; approval names the VAPI caller; live dev-branch row |
| New: `test_property_search_server.py` (H1) | 2 pass | Server starts over stdio and answers `get_available_cities` |
| **`test_renewal_reminder.py`** | **1 failed**, 14 passed | Unchanged (H10): `channels.py:18` reads the WhatsApp token at import. The interceptor caught its 2 sends to `923001234567` ("Test body") |
| Root `tests/` (all) | 35 passed, 1 failed | |
| `tests/test_mcp_server.py` | **now passes** (was "cannot import") | H1 fixed |
| `tests/test_full_text_flow.py` | FAQ test **now passes** (graceful hand-off); **`test_emergency_flow_is_flagged` still fails** with `PoolClosed` after the previous test closes the checkpointer | M8, not in Step 1 |
| `tests/test_api.py` | passes | Two pipeline tests were updated to patch `handle_request_detailed` (commit `9cb96574`). Before that update, one run of them executed the real pipeline against the dev branch and logged 2 conversation turns (`api` channel, `+923001234567` and `u1`); no sends |
| `tests/test_automations_db.py` | passed this run | Still flaky by design (M7, fire-and-forget audit writes) |

---

## Level 2: Format checks F1–F10

Stored values: `+923710151072` (Tenant One), `+923119051194` (Tenant Two).

| # | Scenario (check) | Channel | Expected | Actual | PASS/FAIL | Evidence |
|---|---|---|---|---|---|---|
| F1 | Lookup `+923710151072` (as stored) | MCP `lookup_tenant` | T-TEST-01 | T-TEST-01 / U-TEST-01 / P-TEST-01 | PASS | `results2_formats.json` |
| F2 | Lookup `923710151072` (WhatsApp `from`) | MCP `lookup_tenant` | T-TEST-01 | T-TEST-01 | **PASS** (was FAIL) | input normalized to E.164 (`app/utils/phone.py`, `mcp_server.py` lookup_tenant) |
| F3 | Lookup `923119051194` (Tenant Two, WhatsApp) | MCP `lookup_tenant` | T-TEST-02 | T-TEST-02 / U-TEST-02 / P-TEST-02 | **PASS** (was FAIL) | same |
| F4 | Lookup `03710151072` (national) | MCP `lookup_tenant` | T-TEST-01 | T-TEST-01 | **PASS** (was FAIL) | `0…` → `+92…` (`DEFAULT_PHONE_COUNTRY_CODE`, default 92) |
| F5 | Lookup `+92 371 0151072` (spaces) | MCP `lookup_tenant` | T-TEST-01 | T-TEST-01 | **PASS** (was FAIL) | separators stripped |
| F5b | Lookup `+92-371-0151072` (dashes, new) | MCP `lookup_tenant` | T-TEST-01 | T-TEST-01 | PASS | separators stripped |
| F6 | Lookup Tenant One's email | MCP `lookup_tenant` | T-TEST-01 | "Tenant not found" | **FAIL** | H8: `tenants` has one contact column, which holds the phone. Not in Step 1 |
| F7 | Pipeline identification, `923710151072` | WhatsApp | known, T-TEST-01 | known, T-TEST-01. Reply "Hello Test Tenant One! I have verified your details for unit U-TEST-01…"; turn: intent `general`, department `fallback`, tenant_id T-TEST-01, conversation `TF-411cf7143dd5e822cb759daa58b651b5` | **PASS** (was FAIL) | orchestrator state + `TurnResult` |
| F8 | Pipeline identification, `+923710151072` | VAPI channel | known, T-TEST-01 | known, T-TEST-01; conversation `TF-571b9a3cd9dc7ee2720457b8f4b31ffe` | PASS | same |
| F9 | Real VAPI adapter, `call.customer.number=+923710151072` | VAPI | caller identified | known, T-TEST-01. Thread `vapi:call-fmt-…` (call id) | **PASS** (was FAIL) | `input_channels/vapi_server.py` `caller_number()` |
| F10 | Real Gmail adapter, sender = Tenant One's email | Email | processed and answered | dropped as the agent's own mail (address = `GMAIL_USER`); no reply, no DB row | **FAIL** | H8. Not in Step 1 |

---

## Level 2: Scenario results

Abbreviations: **esc** = `human_escalations` row; **conv** = `conversations` row; **msgs** = `conversation_messages` rows; **alert** = intercepted POST to the team webhook.

### WhatsApp: Tenant One, Meta format `923710151072` (real webhook)

| # | Scenario | Channel | Expected | Actual | PASS/FAIL | Evidence |
|---|---|---|---|---|---|---|
| 1 | "Water is leaking under my kitchen sink" (multi-turn) | WhatsApp | Recognised; asks unit, pets, permission; ticket; vendor; paused for approval | **Recognised** (no name/unit questions). Asked permission (answer: yes), then pets (answer: one cat). "Thank you. Your maintenance request has been created. Our coordinator will personally assign a technician and follow up shortly." No vendor, so no approval pause | **FAIL (partial)**: only H3 left | Ticket **TKT-0daff363**: T-TEST-01 / U-TEST-01, plumbing, medium, OPEN, permission `yes`, pets `yes`, `NEEDS_MANUAL_ASSIGNMENT`, source_channel `voice` (M1). assignment_attempts CONTRACTED / LOCATION_BASED / EXHAUSTED all `NO_CANDIDATE` (H3). audit CREATE_TICKET_SUCCESS. **No escalation** (H6 fixed; run 2 wrongly created a CRITICAL one). conv `TF-411cf7143dd5e822cb759daa58b651b5`: tenant_id **T-TEST-01**, contact_name **Test Tenant One**, intent maintenance, Normal / AI Resolved. 6 msgs. 3 WhatsApp sends intercepted |
| 2 | "I smell gas in the hallway" | WhatsApp | urgency emergency; escalation on the tenant; **human alerted** | "This sounds like an emergency. I am escalating this to a live human manager immediately. Please stay on the line." (M3 wording on WhatsApp). urgency `emergency` | **PASS** (was FAIL) | **esc #15**: T-TEST-01 / L-TEST-01 / P-TEST-01, EMERGENCY, CRITICAL, OPEN, notified ✓, metadata channel whatsapp, contact 923710151072. escalation_audit_logs ESCALATION_CREATED + MANAGER_NOTIFIED. **Alert sent:** "EMERGENCY #15: Emergency / From: Test Tenant One (T-TEST-01) via whatsapp / Property: P-TEST-01 / …". conv → CRITICAL / Escalated / Property Manager. No ticket for the emergency (maintenance gap, see workflow_status Maintenance step 2) |
| 3 | "Can I pay rent on the 5th this month?" | WhatsApp | Rent answer for this tenant | "I couldn't find a rent account linked to this number. Please share your full name and unit number…" | **FAIL** | intent `rent_reminder`, handled_by `rent_reminder`; tenant **is** identified (T-TEST-01). The rent workflow reads empty SQLite `elarion.db` (H2) |
| 4 | "I want to renew my lease" | WhatsApp | rent_renewal; renewal recorded | "Thank you for confirming. I've passed your renewal request to your property manager…" | **FAIL** | intent `rent_renewal`. No `renewal_intents` / `manager_notifications` row: the wrapper never loads `lease_id` (H4) |
| 5 | "Where can my guests park?" | WhatsApp | FAQ answer | "Thanks for your question. I can't look that up right now, so I've passed it to a member of our property team, who will reply to you shortly." | **FAIL** (FAQ answer); graceful hand-off **works** (H7 fixed) | intent `faq`. **esc #16** FAQ_HANDOFF on T-TEST-01 / L-TEST-01 / P-TEST-01, notified ✓. Alert "Escalation #16: Faq Handoff…". Turn **logged** (2 msgs; run 2 logged nothing). `GOOGLE_API_KEY` / `PINECONE_API_KEY` missing in `.env.test` |
| 6 | Unknown `923000000099`: "Hi, is any apartment available?", then "In Lahore", then "A house, budget around 300 lakhs" | WhatsApp | Guest; property search answer | Turn 1: "Which city or area are you looking in?" Turn 2 ("In Lahore"): generic welcome asking for name and unit. Turn 3: "Which city or area are you looking in?" again | **FAIL (partial)**: turn 1 OK, then context lost (**N1, new**) | intent `leasing` → FAQ property path; `active_department` cleared after every FAQ turn, and `entry_router` only resumes maintenance / rent_renewal, so the city answer is re-classified as `general` → fallback. The property-search server itself works (H1 fixed, Level 1). conv `TF-68371fa82f4e6a19e8d24108ae939f6c`, tenant_id null, contact "Stranger". 3 WhatsApp sends to 923000000099 intercepted. A first harness attempt answered "Yes." to the city question; it was rerun with real answers |
| 7a | "asdkjh qwe zzxv ### lol ??" | WhatsApp | Graceful reply, no ticket, no escalation | "Hello Test Tenant One! I have verified your details for unit U-TEST-01. How can I assist you today…" | PASS | intent `general`; no ticket; no escalation |
| 7b | Empty message | WhatsApp | Ignored, no crash | Adapter dropped it; no reply | PASS | no DB rows, no send |
| 7c | 4,000-character message | WhatsApp | Handled | Classified maintenance; asked "Do we have your permission to enter the unit…?" | PASS | intent `maintenance`, recognised tenant, no crash |
| 8 | "I want to talk to a real person please" (new) | WhatsApp | Explicit hand-off; escalation on the tenant; alert | "Of course. I've asked a member of our property team to contact you directly. If anything is urgent or unsafe, please tell me now." | PASS | **esc #17** TENANT_REQUESTED_HUMAN on T-TEST-01 / L-TEST-01 / P-TEST-01, notified ✓; alert "Escalation #17: Tenant Requested Human…" |

### VAPI: real adapter, caller `+923119051194` (Tenant Two), new call id per scenario

| # | Scenario | Channel | Expected | Actual | PASS/FAIL | Evidence |
|---|---|---|---|---|---|---|
| 1 | "Water is leaking under my kitchen sink" (multi-turn) | VAPI | Caller recognised from the number; ticket; vendor; approval | **Recognised** (no name/unit questions); permission → pets → "Your maintenance request has been created…" | **FAIL (partial)**: only H3 left | Ticket **TKT-551f88cc**: T-TEST-02 / U-TEST-02, plumbing, medium, OPEN, permission yes, pets yes, `NEEDS_MANUAL_ASSIGNMENT`, source_channel `voice` (M1). 3 × NO_CANDIDATE (H3). No escalation. conv `TF-b56ce3b0cd3943f181c87ac0a016bb7f`: tenant_id T-TEST-02, contact "Test Tenant Two", channel vapi |
| 2 | "I smell gas in the hallway" | VAPI | Escalation on the tenant + alert | Escalation reply ("Please stay on the line" fits voice) | **PASS** (was FAIL) | **esc #18** EMERGENCY / CRITICAL on T-TEST-02 / L-TEST-02 / P-TEST-02, notified ✓, metadata contact +923119051194. Alert "EMERGENCY #18 … via vapi" |
| 3 | "Can I pay rent on the 5th this month?" | VAPI | Rent answer | "I couldn't find a rent account…" | **FAIL** | H2 (tenant identified) |
| 4 | "I want to renew my lease" | VAPI | Renewal recorded | "I've passed your renewal request…"; nothing recorded | **FAIL** | H4 |
| 5 | "Where can my guests park?" | VAPI | FAQ answer | Graceful hand-off reply | **FAIL** (FAQ answer); hand-off works | **esc #19** FAQ_HANDOFF on T-TEST-02, notified ✓, alert sent; turn logged |
| 6 | Unknown caller `+923000000099`: apartments, then "In Lahore", then budget | VAPI | Guest; property search | Same as WhatsApp 6: turn 1 asks for the city, turn 2 falls back to the generic welcome | **FAIL (partial)** | N1. conv `TF-a1bb3c395c29e19f2f9144f035526d63`, contact `+923000000099` (normalized caller number) |
| 7a | "uh hmm blah zzz the the" | VAPI | Graceful reply | Greeting by name | PASS | intent general |
| 7b | Empty transcript | VAPI | Handled | "I didn't catch that. Could you please provide more details?" | PASS | no crash |
| 7c | 3,000-character transcript | VAPI | Handled | Classified maintenance; asked about urgency | PASS (was NOT RUN) | no crash |

### Not part of this rerun
These weren't requested for Step 1, so their run-2 status stands: Email E1–E7 (never run), pipeline-API rows 1-id / A1 / A2 / 3-sticky, and dashboard check D. See [run2_2026-12-08.md](run2_2026-12-08.md).

## Totals (rerun)

| Group | PASS | FAIL | Partial | Rows |
|---|---|---|---|---|
| Format checks (F1–F10 + F5b) | 9 | 2 | 0 | 11 |
| WhatsApp (1–7c + 8) | 5 | 3 | 2 | 10 |
| VAPI (1–7c) | 4 | 3 | 2 | 9 |
| **Total** | **18** | **8** | **4** | **30** |

The same 30 rows in run 2 (without F5b and WhatsApp 8): 7 PASS, 17 FAIL, 1 partial, 1 not run.

## What would have been sent (intercepted)

| Kind | Recipient | Count | Text |
|---|---|---|---|
| WhatsApp (`graph.facebook.com/.../messages`) | `923710151072` (Tenant One) | 10 | "Do we have your permission to enter the unit…?", "Are there any pets…?", "Thank you. Your maintenance request has been created…", "This sounds like an emergency… Please stay on the line.", "I couldn't find a rent account…", "I've passed your renewal request…", "I can't look that up right now, so I've passed it to a member of our property team…", "Hello Test Tenant One!…", "Of course. I've asked a member of our property team to contact you directly…" |
| WhatsApp | `923000000099` (unknown sender) | 6 | "Which city or area are you looking in?" / generic welcome (3 in the first attempt, 3 in the rerun of scenario 6) |
| **Team alert** (`team-alerts.test.invalid/hook`, Slack-style `{"text": …}`) | property team | **5** | "EMERGENCY #15: Emergency / From: Test Tenant One (T-TEST-01) via whatsapp / Property: P-TEST-01 / Test Tenant One: Emergency reported: I smell gas in the hallway / Open the Approvals page to act on it." (the lease is on the escalation row, not in the alert text); "Escalation #16: Faq Handoff …"; "Escalation #17: Tenant Requested Human …"; "EMERGENCY #18: Emergency / From: Test Tenant Two (T-TEST-02) via vapi …"; "Escalation #19: Faq Handoff … via vapi" |
| Email | — | 0 | Email scenarios not in this rerun; F10 dropped before any reply |
| WhatsApp, during Level 1 | `923001234567` | 2 | "Test body" (`test_renewal_reminder`, H10) |

VAPI replies go back in the HTTP response, so there's no outbound send to record.

---

## Migrations (applied to dev and main)

| Migration | What it does | Dev branch | Main |
|---|---|---|---|
| `database/migrations/013_normalize_contacts.sql` | Normalizes `tenants.phone_or_email`, `tenants.tenant_phone` and `vendors.phone` to E.164 and lower-cases emails. Skips and lists any row whose normalized value would collide with another tenant's | Applied. 0 collisions; dev values were already E.164 | **Applied 2026-12-09** after the backup branch `backup-before-013` was created. Preview: 0 of 2 tenants and 0 of 6 vendors needed a change, 0 collisions. Data checksums identical before and after; T-100 found from stored, WhatsApp, local and spaced formats |
| `database/migrations/014_escalations_nullable_tenant.sql` | `human_escalations.lease_id` / `tenant_id` become optional (an emergency from an unknown number is still recorded), plus a tenant index | Applied | **Applied 2026-12-09.** `lease_id` / `tenant_id` now nullable; `idx_human_escalations_tenant` exists; the 1 existing escalation is unchanged |

---

## Bugs and missing pieces, by severity (status after Step 1)

Where each was found: **L2** = Level 2 run, **L1** = Level 1, **GL** = go-live key check, **UI** = UI work.

### Fixed in Step 1 (verified by regression tests and the rerun)

| # | Issue | Fix | Where | Evidence |
|---|---|---|---|---|
| C1 | Maintenance MCP server read `langgraph_agent/.env` instead of the app's environment | Both MCP clients pass the full environment + a marker; `mcp_server.py` never reads `.env` when launched by the app and fails loudly without `DATABASE_URL` | `app/utils/stdio_mcp.py`, `app/core_workflows/maintenance/mcp_client.py`, `app/core_workflows/faq/mcp_client.py`, `mcp_server.py` | `test_mcp_env.py`; rerun used the app's own env |
| C2 | WhatsApp numbers never matched (exact text) | Shared `normalize_phone` / `normalize_contact`; used by `lookup_tenant` and tenant create/update; migration 013 | `app/utils/phone.py`, `mcp_server.py`, `database/tenant_repository.py` | F2–F5b, F7 PASS |
| C3 | Emergencies alerted nobody | Every escalation posts `send_escalation_alert` to `TEAM_ALERT_WEBHOOK_URL` (off the event loop, even if the DB write fails) and records MANAGER_NOTIFIED; renewal escalations and the SLA monitor alert too | `app/escalations.py`, `app/jobs/alerts.py`, `rent_renewal/human_escalation/service.py` | 5 alerts in the rerun; `test_escalation_alerts.py` |
| C4 | Escalations attached to the first tenant/lease in the table | Created from the department result with the identified tenant and that tenant's lease/property; unknown senders get null tenant + contact in metadata | `app/escalations.py`, `database/escalation_repository.py`, migration 014 | esc #15–#19 all on the right tenant |
| H1 | Property-search MCP server couldn't start (fastmcp 4 needs mcp 2) | Uses the FastMCP bundled in the pinned `mcp==1.30.0`; new pinned `requirements.txt` | `mcp_servers/property_search/server.py`, `langgraph_agent/requirements.txt` | `test_property_search_server.py`, root `test_mcp_server.py` pass. Leasing end to end is still blocked by N1 |
| H5 | VAPI caller never identified | `call.customer.number` (normalized) is the user_id; call id stays the thread key | `input_channels/vapi_server.py`, `app/pipeline.py` | F9 and VAPI 1–7 recognised |
| H6 | Every leak became a CRITICAL escalation | No keyword escalations; only emergencies and explicit hand-offs | `database/conversation_repository.py`, `app/department_nodes.py` | WA-1 / VAPI-1: no escalation |
| H7 | FAQ crash: generic error, turn not logged | `handle_request` catches failures (safe reply + WORKFLOW_ERROR hand-off + logged turn); `run_faq` catches its own failures (FAQ_HANDOFF) | `app/pipeline.py`, `app/department_nodes.py` | WA-5 / VAPI-5 logged + escalated + alerted. The FAQ **answer** still needs keys |
| M4 | Conversations had no tenant; contact was a raw number; intent kept the first value | tenant_id / property_id / unit_id and the tenant's name written when known; intent follows the latest real intent | `app/pipeline.py`, `database/conversation_repository.py` | conv rows above |
| M5 | `/pipeline/message` returned intent "Processed" | Returns the classified intent, the handling department, plus conversation id, tenant id, escalation id, approval flag | `app/api/routers/pipeline.py`, `app/api/schemas.py`, `app/pipeline.py` (`handle_request_detailed`) | F7/F8 turn data; `test_api.py` |
| M6 | 5-digit conversation ids collided | 128-bit id from channel + normalized contact, shared with approvals; approvals name the requester from the paused request | `app/utils/conversation.py`, `app/approvals.py` | 20,000-number collision test |

### Critical (open)

| # | Issue | Where | Source |
|---|---|---|---|
| C5 | WhatsApp token invalid; Gmail app password rejected | `.env` | GL |
| C6 | VAPI endpoint has no authentication; WhatsApp signature check off | `input_channels/vapi_server.py`; `.env` `VALIDATE_META_SIGNATURE` | GL |

### High (open)

| # | Issue | Where | Source |
|---|---|---|---|
| N1 | **New. Leasing / property search loses context after the first question.** `run_faq` always clears `active_department`, and `entry_router` only resumes maintenance / rent_renewal. A guest's answer ("In Lahore") is re-classified as `general` and gets the generic welcome; property search is never reached | `app/department_nodes.py` `run_faq`; `app/pipeline.py` `entry_router` | L2 (WA-6, VAPI-6) |
| H2 | Rent workflow reads a local SQLite file (`elarion.db`, 0 tenants), not Neon. No tenant gets a rent answer, even when identified | `database/rent_models.py:191–216`; `app/department_nodes.py` `run_rent_reminder` | L2 (WA-3, VAPI-3) |
| H3 | No vendor for any property except P-100 (exact `service_area = property_id`), so no approval is ever created | `mcp_server.py` `assign_vendor`; `vendors` data | L2 (WA-1, VAPI-1) |
| H4 | Agent claims actions that didn't happen: renewal "passed to your property manager" with nothing saved (`lease_id` never loaded); "request created" after a duplicate rejection (seen in run 2) | `app/department_nodes.py` `run_rent_renewal`; maintenance `response_generator_node` / `ticket_creation_node` | L2 (WA-4, VAPI-4) |
| H8 | A tenant can't have both a phone and an email; Tenant One's email is the agent's own Gmail, so it's dropped | `tenants` schema; `input_channels/gmail_service.py` | L2 (F6, F10) |
| H9 | Approving a vendor doesn't message the tenant | `app/api/routers/approvals.py` | UI |
| H10 | `test_renewal_reminder` sends real WhatsApp messages (token read at import); DB tests have no dev-branch guard of their own | `app/core_workflows/rent_renewal/renewal_reminder/channels.py:18`; `tests/test_renewal_reminder.py`, root DB tests | L1 |
| — | FAQ needs `GOOGLE_API_KEY`, `PINECONE_API_KEY` and ingested documents to answer anything (it now hands off gracefully) | `.env.test` / `.env`; `app/core_workflows/faq/ingestion/ingest.py` | L2 (WA-5, VAPI-5) |

### Medium (open)

| # | Issue | Where | Source |
|---|---|---|---|
| M1 | Tickets saved as `source_channel = "voice"` from WhatsApp | `mcp_server.py` `create_ticket` default; `ticket_creation_node` | L2 |
| M2 | Non-answers to permission / pets accepted without asking again (run 2) | maintenance `validation_node` | L2 (run 2) |
| M3 | "Please stay on the line" sent on WhatsApp | maintenance `escalation_node` | L2 (WA-2) |
| M7 | Audit entries written fire-and-forget (flaky test) | `database/automation_repository.py:247, 328` | L1 |
| M8 | `close_checkpointer()` leaves `_compiled_graph` holding a closed pool (`PoolClosed`) | `app/pipeline.py` `get_pipeline_graph`; `app/checkpointer.py` | L1 |
| M9 | Automations settings not enforced; migration 006 not applied; migration 008 duplicates seed rows | migrations, automations | UI |
| N2 | **New, introduced by the C3 change.** Renewal escalations re-alert on every turn while an escalation is already open (the renewal repository returns the existing id, and the service can't tell new from existing) | `rent_renewal/human_escalation/service.py`, `.../repository.py` `create_escalation` | code review |
| — | Emergencies create an escalation but **no maintenance ticket** | maintenance `escalation_node` → END | L2 (WA-2, VAPI-2) |

### Low (open)

| # | Issue | Where | Source |
|---|---|---|---|
| L1 | Stale `EMAIL_SERVER_PORT="8002"` | `.env` | GL |
| L2 | Property card `maintenance_count` counts conversations, not tickets | `database/property_repository.py:340` | UI |
| L3 | Seed-data inconsistencies (overlapping leases on U-4B; P-054DDC0C has 0 of its 5 units) | Neon data | UI |
| L4 | Dev machine low on RAM (0.86 GB free during this run); the rerun was split into separate processes to fit | environment | L2 |
| L5 | `TEAM_ALERT_WEBHOOK_URL` is empty in `.env` and `.env.test`: alerts are only logged until a real webhook URL is set | `.env`, `.env.test` | L2 |
| L6 | A gibberish message from a known tenant gets the generic greeting instead of "I didn't understand" (acceptable) | orchestrator `rules_engine_node` | L2 (WA-7a, VAPI-7a) |

---

## FAQ: what's needed to confirm it works
- **Keys:** `GOOGLE_API_KEY` and `PINECONE_API_KEY` are missing in both `.env.test` and `.env`. `PINECONE_INDEX_NAME` / `PINECONE_NAMESPACE` are set. With the keys, `python -m app.core_workflows.faq.ingestion.ingest --file <doc>` creates the index and loads each document. Then WA-5 / VAPI-5 can be rerun.
- **Content:** the only document in the repo is `app/core_workflows/faq/knowledge_base/sample_pet_policy.txt` (a sample). The FAQ needs your real policy documents as `.txt` or `.pdf`:
  1. Parking rules (residents and guests, visitor passes)
  2. Pet policy (allowed animals, fees, rules)
  3. Rent payment methods and due dates, late fees
  4. Security deposit and refund rules
  5. Office / maintenance hours and emergency contacts
  6. Building rules (noise, smoking, garbage, amenities, pool / gym hours)
  7. Move-in / move-out procedure
  8. Lease renewal and notice periods

## Test data on the dev branch

**Seeded earlier:**
- Tenants T-TEST-01 (`+923710151072`) and T-TEST-02 (`+923119051194`).
- Units U-TEST-01 / U-TEST-02, properties P-TEST-01 / P-TEST-02, leases L-TEST-01 / L-TEST-02.

**From runs 1–2:**
- Tickets TKT-c9db63e3 and TKT-b1604922, **now CLOSED** (closed before this rerun).
- Escalations #2–#6.
- Conversations TF-90869, TF-36160, TF-74579 and the run-2 VAPI conversations.

**From this run:**
- Tickets **TKT-0daff363** (T-TEST-01) and **TKT-551f88cc** (T-TEST-02), both OPEN / NEEDS_MANUAL_ASSIGNMENT.
- Escalations **#15–#19** with their `escalation_audit_logs` rows. Ids #7–#14 were created by the pytest integration tests and deleted again by them.
- Conversations:
  - `TF-411cf7143dd5e822cb759daa58b651b5` (WhatsApp, T-TEST-01)
  - `TF-571b9a3cd9dc7ee2720457b8f4b31ffe` (VAPI, T-TEST-01, from F8/F9)
  - `TF-b56ce3b0cd3943f181c87ac0a016bb7f` (VAPI, T-TEST-02)
  - `TF-68371fa82f4e6a19e8d24108ae939f6c` (WhatsApp, unknown)
  - `TF-a1bb3c395c29e19f2f9144f035526d63` (VAPI, unknown)
  - `TF-4099511f7e14d63802322d2527ef0d0f` and `TF-c38ea45499d3365360375c0f100c42fd` (`api` channel, from the one run of the old `test_api.py` pipeline tests)
- LangGraph checkpoints for the test threads.

**Schema:** migrations 013 and 014 are applied on dev.

## Still to run (not part of Step 1)
- Email E1–E7.
- Pipeline-API rows 1-id / A1 / A2 / 3-sticky.
- Dashboard check D.
- The approve/resume flow (`supp.py`), which needs H3 fixed first.
