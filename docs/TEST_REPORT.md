# Test Report: Elarion / UnitRally (2026-12-08, run 2)

**Scope:** Level 1 (automated tests) and Level 2 (scenarios through the real pipeline), on the **Neon dev branch** from `langgraph_agent/.env.test`.
**No application code was changed.** Everything used for testing lives in the scratchpad: `C:\Users\ali\AppData\Local\Temp\claude\s\180030581960\scratchpad\l2\`.

## Summary

| Area | Result |
|---|---|
| Level 1: `langgraph_agent/tests` | 192 passed, **1 failed**, 2 skipped |
| Level 1: `tests/` (root) | 27 passed, **2 failed**, **1 file cannot import**; plus 1 flaky failure seen when run alone |
| Level 2: scenarios run | 28 of 37 planned. **The system stopped the run for low memory** (7.9 GB RAM, 1.3 GB free afterwards; C: drive 245 MB free). Not run: Email scenarios 1–7, VAPI 7c, dashboard endpoint check, the vendor approve/reject flow |
| Level 2: PASS / FAIL | **7 PASS, 19 FAIL, 2 partial**, 9 not run |
| Outbound sends | All intercepted. **12 would-be sends**, all WhatsApp replies. **0 team alerts, 0 emails** (see "What would have been sent") |
| Main database | Never written. One connection was opened while I tested the safety guard; no query ran (details below) |

**Go-live blockers found by this run:**
1. **WhatsApp users are never recognised.** Meta sends `923710151072` while the database stores `+923710151072`, and the lookup compares the exact text.
2. **Emergencies notify no human.** The pipeline never calls the alert service.
3. **Every escalation is attached to the wrong tenant** (T-100 / L-001 / P-100).
4. **The rent workflow reads an empty local SQLite file** instead of Neon.
5. **No vendor is ever proposed for a new property,** so the manager approval step is never reached.

---

## Test setup and safety

**Database**
- `.env.test` host check passed: its `DATABASE_URL` host differs from `.env`, and no other key differs.
- **Found during setup:** the maintenance MCP server runs as a subprocess. The `mcp` library passes it only a few system variables, so the server calls `load_dotenv()` and reads `langgraph_agent/.env`, which points at **main**. Without a workaround, the test run would have created tickets in the production database (see bug **C1**).
- **Workaround, in the test harness only:**
  - Both MCP servers start through `mcp_wrap.py`, which loads `.env.test` first.
  - In every test process, psycopg is patched so any connection to the main host raises `BLOCKED`.
- **Disclosure:** while testing that guard, my first version missed the `psycopg.connect` alias. **One connection to the main database was opened and closed with no query run** (nothing read or written). The fixed guard then blocked all three connection paths: `psycopg.connect`, `Connection.connect` and the async pool. During the scenario runs there were 0 `BLOCKED` events, meaning nothing tried to reach main.

**Outbound sends**
- `intercept.py` stops every outbound send and records it, in the main process and in the MCP subprocesses. That covers HTTP from `requests` and `httpx`, SMTP, Resend and IMAP.
- Only `api.groq.com` (the LLM) is let through.
- `TEAM_ALERT_WEBHOOK_URL` was set to a fake address (`https://team-alerts.test.invalid/hook`), so any alert the code tried to send would be captured. The real `.env` has it empty.

**Test data created on the dev branch**

| Tenant | Phone (stored as given) | Unit / property | Lease |
|---|---|---|---|
| T-TEST-01 Test Tenant One | `+923710151072` | U-TEST-01 (T1-101) / P-TEST-01 | L-TEST-01, ends 2027-01-31 |
| T-TEST-02 Test Tenant Two | `+923119051194` | U-TEST-02 (T2-202) / P-TEST-02 | L-TEST-02, ends 2027-06-30 |

Tenant One's email could not be stored. `tenants` has a single contact column (`phone_or_email`), so a tenant can have a phone or an email, not both.

**How each channel was driven (real adapters, in one process)**
- **WhatsApp:** Meta-shaped payloads posted to the real `POST /whatsapp/webhook`, using Meta's real `from` format (no `+`). Signature checking is off in the env.
- **VAPI:** the real `POST /vapi/chat/completions`, with `call.customer.number` set. Every scenario used a new call id, like a new phone call.
- **Email:** raw RFC 822 messages passed to the real `gmail_service._process_email_message`.
- **Identified-tenant path and approvals:** `POST /api/v1/pipeline/message` and `/api/v1/approvals` on the core app.

---

## Level 1: Automated tests (dev branch, guarded)

| File | Result | Failure reason |
|---|---|---|
| langgraph_agent/tests: test_approvals, department_nodes, document_tracking, emergency_keywords, human_escalation, lease_expiry_tracking, mcp_client_lock, orchestrator_routing, renewal_intent, rent_reminder, rent_renewal, urgency_labels | all pass (19, 4, 15, 22, 16, 39, 3, 15, 17, 7, 3, 18) | |
| test_gmail_auth.py | 2 skipped | Opt-in (`RUN_GMAIL_AUTH_TEST=1`) |
| **test_renewal_reminder.py** | **1 failed**, 14 passed | `test_mock_whatsapp_dispatch_when_unconfigured` expects `MOCKED` and gets `SENT`. `channels.py:18` reads the WhatsApp token once at import, so clearing the environment in the test has no effect and it **sends to the real Graph API**. In this run the interceptor caught 2 such sends to `923001234567` with the text "Test body"; without the interceptor they would have been real WhatsApp messages |
| tests/test_api, test_db, test_formatter_node, test_property_search | all pass (6, 10, 3, 3) | |
| **tests/test_mcp_server.py** | **cannot import** | Venv has `fastmcp 4.0.10` + `mcp 1.30.0`: *"FastMCP server support is not installed"*. The same error stops the property-search MCP server in production (bug **H1**) |
| **tests/test_automations_db.py** | 5 passed in the folder run; **1 failed when run alone**, passed on a second solo run (flaky) | `test_create_custom_automation_db` found no audit row. Audit entries are written with a fire-and-forget `asyncio.create_task` (`database/automation_repository.py:247` and `:328`), so a read made straight after the write can miss them |
| **tests/test_full_text_flow.py** | **2 failed** | `test_faq_flow_returns_answer`: `GOOGLE_API_KEY is not set`. `test_emergency_flow_is_flagged`: `PoolClosed`, because the previous test called `close_checkpointer()` while `pipeline._compiled_graph` stayed cached with the closed pool. **It passes when run alone** |

---

## Level 2: Phone and email format tests

Database value: `+923710151072` (Tenant One), `+923119051194` (Tenant Two).

| Check | Input | Result | PASS/FAIL |
|---|---|---|---|
| `lookup_tenant` (MCP) | `+923710151072` (as stored; VAPI's `customer.number` format) | T-TEST-01 found | PASS |
| `lookup_tenant` | `923710151072` (**WhatsApp Cloud API `from`**) | Tenant not found | **FAIL** |
| `lookup_tenant` | `923119051194` (Tenant Two, WhatsApp format) | Tenant not found | **FAIL** |
| `lookup_tenant` | `03710151072` (local) | Tenant not found | **FAIL** |
| `lookup_tenant` | `+92 371 0151072` (spaces) | Tenant not found | **FAIL** |
| `lookup_tenant` | `hamzahayat0310@gmail.com` | Tenant not found (no column for a second contact) | **FAIL** |
| Pipeline identification, `whatsapp` channel | `923710151072` | `status: unknown`; agent asks for name and unit | **FAIL** |
| Pipeline identification, `vapi` channel | `+923710151072` | `status: known`, T-TEST-01 | PASS |
| **Real VAPI adapter** with `customer.number=+923710151072` | user_id becomes the **call id** | `status: unknown`; the number is never used | **FAIL** |
| **Real Gmail adapter**, sender = Tenant One's email | address equals `GMAIL_USER` (the agent's own inbox) | **Silently dropped** as the agent's own mail: no reply, no DB row | **FAIL** |

**Cause:** `langgraph_agent/mcp_server.py:82` uses `WHERE t.phone_or_email = %s` with no normalization. It's called from `app/orchestrator/nodes.py:115` and `app/core_workflows/maintenance/nodes/receptionist_node.py:33`.

**The code base disagrees with itself:** `database/rent_models.py:209` does strip numbers to digits, but it reads from SQLite (bug H2).

---

## Level 2: Scenario results

Abbreviations: **esc** = row in `human_escalations`; **conv** = row in `conversations`; **msgs** = rows in `conversation_messages`.

### WhatsApp: Tenant One, Meta format `923710151072`

| # | Scenario | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|
| 1 | Water leak, multi-turn | Recognised; asks unit, pets, permission; ticket; vendor; paused for approval | Not recognised, so it asked for name, then unit. **Harness error:** it answered "Unit T1-101" to the permission and pets questions; the agent accepted that, didn't ask again, and stored `unconfirmed`. Ticket created and **correctly linked** to T-TEST-01 through the name fallback. No vendor, no approval | **FAIL** (partial) | Ticket TKT-c9db63e3: plumbing, medium, OPEN, `NEEDS_MANUAL_ASSIGNMENT`, **source_channel `voice`**. assignment_attempts: CONTRACTED / LOCATION_BASED / EXHAUSTED, all `NO_CANDIDATE`. audit CREATE_TICKET_SUCCESS. **esc #2 "Emergency Triage" CRITICAL linked to T-100 / L-001 / P-100.** conv TF-90869 status "AI Resolved"; 10 msgs; 5 WhatsApp replies intercepted |
| 2 | "I smell gas in the hallway" | urgency emergency; escalation; **human alerted** | Reply: "This sounds like an emergency. I am escalating this to a live human manager immediately. **Please stay on the line.**" (a voice phrase on WhatsApp). urgency `emergency` | **FAIL** | esc #3 CRITICAL, **linked to T-100** (wrong tenant). **0 alert sends** although the alert URL was set. No ticket. conv TF-90869 → "Escalated", human_intervention "Property Manager" |
| 3 | "Can I pay rent on the 5th this month?" | Rent answer for this tenant | "I couldn't find a rent account linked to this number. Please share your full name and unit number…" | **FAIL** | intent `rent_reminder`. Not recognised (format), and the rent workflow reads empty SQLite anyway (see 3-sticky) |
| 4 | "I want to renew my lease" | rent_renewal; renewal recorded | "Thank you for confirming. I've passed your renewal request to your property manager…" | **FAIL** | intent `rent_renewal`. **Nothing written:** no `renewal_intents` row, no escalation. The reply claims an action that didn't happen |
| 5 | "Where can my guests park?" | FAQ answer | "Sorry, I ran into an error processing that. Please try again shortly." | **FAIL** | intent `faq`. `handle_request` raised an exception (`GOOGLE_API_KEY` missing), so **the turn isn't logged** (no msgs) |
| 6 | Unknown number `923000000099`: "Hi, is any apartment available?" | Treated as guest; property search | "Which city or area are you looking in?" | PASS (first turn only) | intent `leasing`, guest. conv TF-74579. The next turn would need the property-search MCP server, which isn't running (H1) |
| 7a | Gibberish | Graceful reply, no ticket | Generic welcome asking for name and unit | PASS | intent `general`, no ticket |
| 7b | Empty message | Ignored, no crash | Adapter dropped it ("malformed"); no reply | PASS | no DB rows, no send |
| 7c | 4,000-character message | Handled | Classified maintenance; asked for name | PASS | intent `maintenance`, no crash |

### Pipeline API: Tenant Two, identified (`+923119051194`), plus Approvals

| # | Scenario | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|
| 1-id | Water leak, identified tenant | Skips the identity questions; ticket; vendor; paused for approval | Skipped name and unit questions (good). Same harness answer error on permission and pets. Ticket created; **no vendor**, so no approval pause | **FAIL** (partial) | TKT-b1604922 linked to T-TEST-02 / U-TEST-02 (correct); `NEEDS_MANUAL_ASSIGNMENT`; source_channel `voice`. **esc #4 CRITICAL linked to T-100.** conv TF-36160: tenant_id NULL, contact_name `+923119051194` |
| A1 | `GET /api/v1/approvals` | Shows the paused maintenance run | HTTP 200: `maintenance: []`, 4 escalations, no errors | FAIL (nothing to approve) | Vendor matching requires `service_area = property_id` exactly (`mcp_server.py` around line 470). All plumbers serve P-100, and the fallback pool has only a `general` vendor |
| A2 | Approve, then confirm the run resumes | Ticket ASSIGNED; tenant told | **Not run.** No paused run existed. A rerun with one test plumber per test property is prepared (`supp.py`) but was not started, because the system had just stopped the harness for low memory | NOT RUN | Approve and resume logic is covered only by the 19 in-memory tests in `test_approvals.py` |
| 3-sticky | Rent question on the same thread after maintenance | Routed to rent with the tenant's data | Routed to `rent_reminder` (routing OK), but "couldn't find a rent account linked to this number" **for an identified tenant** | **FAIL** | `department_nodes.py:312` calls `get_tenant_by_contact`, which reads **`elarion.db` (SQLite, 0 tenants)**, not Neon |

### VAPI: real adapter, caller `+923119051194` (Tenant Two)

| # | Scenario | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|
| 1 | Water leak, multi-turn | Caller recognised from the number; ticket | Not recognised (user_id = call id). Asked name, unit, permission, pets. **Reply: "Your maintenance request has been created"**, but the ticket was **rejected as a duplicate** | **FAIL** | audit `CREATE_TICKET_DUPLICATE` (TKT-b1604922 already open); **no new ticket, yet the tenant is told one was created.** esc #5 CRITICAL on T-100; conv contact_name is the call id |
| 2 | Gas smell | Escalation and alert | Same escalation reply | **FAIL** | esc #6 on T-100; **0 alert sends** |
| 3 | Rent on the 5th | Rent answer | "couldn't find a rent account…" | **FAIL** | as WhatsApp 3 |
| 4 | Renew lease | Recorded | "passed your renewal request…", nothing recorded | **FAIL** | no `renewal_intents` row |
| 5 | Guest parking | FAQ answer | "I'm sorry, I encountered an error." | **FAIL** | FAQ crash; turn not logged |
| 6 | Unknown caller `+923000000099`: apartments | Guest; property search | "Which city or area are you looking in?" | PASS (first turn only) | intent `leasing` |
| 7a | Gibberish | Graceful | Generic welcome | PASS | intent `general` |
| 7b | Empty transcript | Graceful | Generic welcome | PASS | intent `general` |
| 7c | Long transcript | Handled | **Not run** (stopped for low memory) | NOT RUN | |

### Email

| # | Scenario | Result | Evidence |
|---|---|---|---|
| E0 | Tenant One's address (`hamzahayat0310@gmail.com`) | **FAIL** | It's the same account as `GMAIL_USER`, so the adapter drops it as the agent's own mail (`gmail_service.py`, "Skipping message sent by the agent itself"). There's also no email in `tenants`. Pipeline identification on the `email` channel: `unknown` |
| 1–7 | All scenarios from a stand-in sender | **NOT RUN** | Stopped for low memory before the Email section started |

### Dashboard endpoints
**NOT RUN** (stopped for low memory). The new rows exist in the tables the dashboard reads:
- tickets TKT-c9db63e3 and TKT-b1604922
- conversations TF-90869, TF-36160, TF-74579 and the VAPI `TF-…` rows
- escalations #2–#6

## What would have been sent (intercepted)

| Kind | Recipient | Count | Text (examples) |
|---|---|---|---|
| WhatsApp (`graph.facebook.com/.../messages`) | `923710151072` (Tenant One) | 11 | "Could you please provide your full name?" … "Thank you. Your maintenance request has been created…" / "This sounds like an emergency… Please stay on the line." / "I couldn't find a rent account…" / "Sorry, I ran into an error processing that…" |
| WhatsApp | `923000000099` (unknown sender) | 1 | "Which city or area are you looking in?" |
| Team alert (Slack-style webhook) | — | **0** | No alert was attempted for either gas emergency |
| Email (SMTP / Resend) | — | 0 | Email scenarios not run; Tenant One's email was dropped before any reply |
| WhatsApp, during Level 1 | `923001234567` | 2 | "Test body" (from `test_renewal_reminder`) |

VAPI replies go back in the HTTP response, so there's no outbound send to record.

---

## Bugs and missing pieces, by severity

**L2** = confirmed in this Level 2 run; **L1** = Level 1; **GL** = go-live key check (same day); **UI** = found during the UI work.

### Critical

| # | Issue | Where | Source |
|---|---|---|---|
| C1 | **Maintenance MCP server ignores the process's database settings.** The subprocess gets no `DATABASE_URL` and reads `langgraph_agent/.env` itself. Any test, staging or Docker setup that sets `DATABASE_URL` by environment variable still writes tickets to whatever `.env` says, and if there's no `.env` file the server exits with "DATABASE_URL is not set" | `app/core_workflows/maintenance/mcp_client.py:18` (no `env=`); `langgraph_agent/mcp_server.py:26` | L2 |
| C2 | **WhatsApp tenants are never recognised.** Meta sends `923…`, the DB stores `+923…`, and the lookup is an exact match | `mcp_server.py:82`; `app/orchestrator/nodes.py:115`; `receptionist_node.py:33` | L2 |
| C3 | **Emergencies notify no human.** The pipeline never calls the alert service: 0 alerts for 2 gas emergencies with the URL configured. The only caller is the SLA monitor job, which needs migration 006 and the scheduler, and both are off | `app/jobs/alerts.py:94`, called only from `app/jobs/maintenance_monitor.py:67/82` | L2 |
| C4 | **Every escalation is attached to the wrong tenant** (all 5 → T-100 / L-001 / P-100) | `database/conversation_repository.py` `record_turn_and_update_state` | L2 (was UI) |
| C5 | WhatsApp token invalid; Gmail app password rejected | `.env` | GL |
| C6 | VAPI endpoint has no authentication; WhatsApp signature check off | `input_channels/vapi_server.py`; `.env` `VALIDATE_META_SIGNATURE` | GL |

### High

| # | Issue | Where | Source |
|---|---|---|---|
| H1 | Property-search MCP server can't start (`fastmcp 4.0.10` + `mcp 1.30.0`), so leasing conversations stop after the first question | `mcp_servers/property_search/server.py`; no pinned requirements | L1 + L2 |
| H2 | **Rent workflow reads a local SQLite file (`elarion.db`, 0 tenants), not Neon.** No tenant can ever get a rent answer | `database/rent_models.py:191–216`; `app/department_nodes.py:312` | L2 |
| H3 | **No vendor for any property except P-100.** The location step is an exact `service_area = property_id` filter (its docstring says "rank"), and the fallback pool has only a `general` vendor. So no approval is ever created and the Approvals queue stays empty | `mcp_server.py` `assign_vendor`, around lines 450–500; `vendors` data | L2 |
| H4 | **Agent claims things that didn't happen.** "Your maintenance request has been created" after a duplicate rejection; "I've passed your renewal request to your property manager" with nothing recorded | maintenance `response_generator_node`; `app/department_nodes.py` `run_rent_renewal` | L2 |
| H5 | VAPI caller never identified: user_id is the call id, and `call.customer.number` is ignored | `input_channels/vapi_server.py` | L2 (was GL) |
| H6 | **Every leak becomes a CRITICAL "Emergency Triage" escalation** (keyword match) while the ticket says urgency medium | `database/conversation_repository.py` `record_turn_and_update_state` | L2 |
| H7 | FAQ crashes without `GOOGLE_API_KEY`/`PINECONE_API_KEY`. The tenant gets a generic error and the turn is never logged | `app/core_workflows/faq/...`; `app/pipeline.py` `handle_request` | L2 |
| H8 | A tenant can't have both a phone and an email (one contact column). Tenant One's email is the agent's own Gmail account, so it's always dropped | `tenants` schema; `input_channels/gmail_service.py` self-sender check | L2 |
| H9 | Approving a vendor doesn't message the tenant (`tenant_notified: false`) | `app/api/routers/approvals.py` | UI |
| H10 | Tests that touch the DB have no dev-branch guard, and one sends real WhatsApp messages | `tests/test_automations_db.py`, `tests/test_full_text_flow.py`, `tests/test_renewal_reminder.py` | L1 |

### Medium

| # | Issue | Where | Source |
|---|---|---|---|
| M1 | Tickets from WhatsApp and the API are saved as `source_channel = "voice"` (default value never overridden) | `mcp_server.py:230` | L2 |
| M2 | Agent accepts non-answers to "permission to enter?" and "pets?" and stores `unconfirmed` without asking again | maintenance `validation_node` | L2 |
| M3 | "Please stay on the line" sent on WhatsApp and email | maintenance `escalation_node` reply text | L2 |
| M4 | `conversations.tenant_id` always NULL; `contact_name` is a raw number or call id; the `intent` column keeps the first intent | `database/conversation_repository.py` | L2 |
| M5 | `/api/v1/pipeline/message` always returns `intent: "Processed"` and `active_department: "orchestrator"` (hard-coded) | `app/api/routers/pipeline.py` | L2 |
| M6 | Conversation id is a 5-digit hash (`% 100000`), so collisions are likely. Tenant One's WhatsApp id is TF-90869, an existing conversation | `app/pipeline.py:201` | L2 |
| M7 | Audit entries written fire-and-forget (flaky test; entries can be lost) | `database/automation_repository.py:247, 328` | L1 |
| M8 | `close_checkpointer()` leaves `_compiled_graph` holding a closed pool (`PoolClosed` on the next call) | `app/pipeline.py` `get_pipeline_graph`; `app/checkpointer.py` | L1 |
| M9 | Automations settings not enforced; migration 006 not applied; migration 008 duplicates seed rows | see run 1 | UI |

### Low

| # | Issue | Where | Source |
|---|---|---|---|
| L1 | Stale `EMAIL_SERVER_PORT="8002"` | `.env` | GL |
| L2 | Property card `maintenance_count` counts conversations, not tickets | `database/property_repository.py:340` | UI |
| L3 | Seed-data inconsistencies (overlapping leases on U-4B; P-054DDC0C has 0 of its 5 units) | Neon data | UI |
| L4 | Dev machine: **C: drive full (245 MB free)** and low RAM; the system stopped the test run | environment | L2 |

---

## To finish Level 2
Not run:
- Email scenarios 1–7
- VAPI 7c
- the dashboard endpoint check
- the approve/reject rerun with one test plumber per test property and correct follow-up answers (`supp.py`, ready)

All of them run in one Python process, about 6 minutes. The system needs more free memory first: close other programs, or allow a rerun. They'll run only when you say so.

**Test data left on the dev branch:**
- tenants T-TEST-01/02 with their units, properties and leases
- tickets TKT-c9db63e3 and TKT-b1604922
- escalations #2–#6
- conversations TF-90869 and TF-36160, plus the VAPI conversations

Running `supp.py` would mark those two tickets CLOSED and add vendors V-TEST-01/02.
