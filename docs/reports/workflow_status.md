# Workflow Status vs Blueprint (2026-12-09)

**Scope:** each blueprint layer, the Orchestrator and the 5 core workflows, compared with the code on branch `new-frontend`. No code was changed.

> **Update 2026-12-09, after Step 1 (Orchestrator foundations + 3 quick FAQ fixes).**
> - **Fixed and verified in [run3_2026-12-09.md](run3_2026-12-09.md) run 3:** C1, C2, C3, C4, H1, H5, H6, H7, M4, M5, M6.
> - **Rewritten:** the Orchestrator section and its summary row.
> - **Not re-scored:** the layer tables and the five workflow sections below still describe the original assessment. Where they cite those bug IDs, the bug is now fixed:
>   - WhatsApp/VAPI identification works.
>   - Escalations are correct and alerted.
>   - FAQ failures hand off gracefully.
>   - The property-search server starts.
> - **New finding:** N1. Leasing loses context after the first question, so leasing still fails end to end.

> **Update 2026-12-10, after Step 2 (Maintenance).**
> - **Fixed and verified in [run4_2026-12-10.md](run4_2026-12-10.md) run 4:** H3, H4, H9, H10, M1, M2, M3, N2, N3, N4, plus the emergency ticket, vendor notification, `get_ticket_status` and SLA-monitor steps.
> - **Rewritten:** the Maintenance section (code 60% → 78%, end to end 30% → 65%).
> - **Dashboard check D** has now been run and passed. The Layer 5 table below still says "not run".
> - **FAQ:** with the dev Pinecone namespace (`policy-docs-dev`), "Can I keep a cat?" is answered with citations. The FAQ section is not re-scored yet.

> **Update 2026-12-11, after Phase 4 (Lease renewal & documents).**
> - **Fixed and verified in [run6_2026-12-11.md](run6_2026-12-11.md) run 6:** H4 for renewal (P4-1/P4-2), manager alerts + Approvals actions, WhatsApp templates, one reminder per lease, honest document replies, live Leasing page, escalation lease (P4-10).
> - **Rewritten:** the Workflow 4 section (code 65% → 85%, end to end 10% → 65%) and its summary row.

> **Update 2026-12-11, after Phase 5 (Rent reminders & arrears).**
> - **Fixed and verified in [latest.md](latest.md) run 8:**
>   - H2: rent moved to Neon (migration 016 on dev); the SQLite rent store is deleted.
>   - Pre-due / due / follow-up / escalation rules per company, with grace period and hold.
>   - Rent escalations in Approvals with a Slack alert.
>   - Balance answers and "I paid" claims; staff confirm / reject / mark paid, with the tenant told.
>   - Currency per company/property; live Rent reminders page.
> - **Rewritten:** the Workflow 2 section (code 55% → 93%, end to end 0% → 70%) and its summary row.
> - **2026-12-12:** migration 016 applied to main; second company C-DEMO-US (USD) holds P-100; payment methods editor per company (P5-13).
> - **Not re-scored:** the Layer 5 table still lists RentReminders as demo-only. It is now live, so 6 of 12 new-UI pages are live.

> **Update 2026-12-13, after Phase 6 (Tenant support & FAQ).**
> - **Fixed and verified in [latest.md](latest.md) run 9:** knowledge base per company (own Pinecone namespace), answers only from the tenant's company documents with the source, honest FAQ_HANDOFF + alert, N1 (property search keeps context, prices in the listing's currency), status intent, Knowledge base page, Ask UnitRally live.
> - **Rewritten:** the Workflow 3 section (code 50% → 92%, end to end 5% → 80%) and its summary row.
> - **Not re-scored:** the Layer 5 table. Knowledge base and Ask are now live too.

**Sources**
- Reading the code (paths below; `langgraph_agent/` is the backend root unless a path starts with `database/` or `UnitRally_Dashboard_Source/`).
- Level 1 + Level 2 results and bug IDs from [docs/reports/latest.md](latest.md). Format checks are **F1–F10**. Scenario rows are **WA-n** (WhatsApp), **API-n** (pipeline API / approvals), **VAPI-n** and **E-n** (email). **D** is the dashboard check.

**Status labels**
- **Built:** the code exists and does the step.
- **Partial:** some code exists, but it is incomplete, unwired or blocked.
- **Missing:** there is no code for the step.

**How the percentages are worked out**
- **Code built %** = share of blueprint steps with code (Built = 1, Partial = 0.5, Missing = 0), adjusted for how much of each Partial step exists.
- **Works end to end %** = share of blueprint steps that worked for a real tenant in the Level 2 run, or would work today with the current config. Steps not tested count as not working unless their only dependency was shown to work.

Both percentages are my estimates from the evidence, not measured coverage.

---

## Layer 1: Input channels

| Blueprint channel | Status | Evidence |
|---|---|---|
| WhatsApp | **Partial** | `input_channels/whatsapp_server.py`: Meta webhook → `handle_request`. **Text only**: line 265 ignores every non-text type (images, documents, voice notes). Tenants aren't recognised (C2, F2/F3/F7). Token invalid (C5). Signature check off (C6) |
| Email | **Partial** | `input_channels/gmail_service.py` (IMAP poll → `_process_email_message` → `handle_request`); `input_channels/email_server.py` (`POST /email/webhook`). Attachments are skipped (line 146). Gmail app password rejected (C5). Tenant One's address equals `GMAIL_USER`, so it's dropped (H8, F10, E0). E1–E7 not run |
| Web form | **Missing** | No public web-form endpoint or page. `POST /api/v1/pipeline/message` exists but needs dashboard auth; it's an internal test endpoint, not a tenant form |
| Voice / VAPI | **Partial** | `input_channels/vapi_server.py` `POST /vapi/chat/completions` → `handle_request`. Caller is never identified because user_id is the call id (H5, F9). No auth (C6) |
| Tenant portal | **Missing** | No tenant-facing UI or login. `users` table / JWT login (migration 007, `app/api/routers/auth.py`) is for staff only |
| Owner messages | **Missing** | No owner entity in the backend, no owner channel. Only a demo route in the old UI: `new-frontend/unit-rally/src/app/(workspace)/owners-demo/` |
| Vendor messages | **Missing** | No inbound vendor channel. Vendors are never messaged outbound either; `commit_assignment` (`mcp_server.py:549`) only updates DB rows |

## Layer 4: Human and system connections

| Connection | Status | Evidence |
|---|---|---|
| Property manager | **Partial** | Approvals queue (`app/api/routers/approvals.py`, `UnitRally_Dashboard_Source/src/pages/Approvals.tsx`, live). Alerts go through `app/jobs/alerts.py` to `TEAM_ALERT_WEBHOOK_URL`, which is **empty in `.env`**, and the pipeline never calls it for emergencies (C3) |
| Maintenance coordinator | **Missing** | No separate role or queue. Same Approvals and Maintenance board as the manager |
| Owner | **Missing** | No owner table, contact, report or approval |
| Vendor | **Partial** | `vendors` table, matching and commit in `mcp_server.py` `assign_vendor` / `commit_assignment`. **Vendors are never contacted.** Matching only works for P-100 (H3). New UI `Vendors.tsx` is demo data |
| PMS | **Missing** | No PMS integration (no Yardi, Buildium or AppFolio client). Neon is the system of record |
| CRM / Sheets | **Missing** | No Sheets or CRM client anywhere in the code |
| Email / WhatsApp APIs | **Partial** | WhatsApp Graph API send in `whatsapp_server.py` and `app/core_workflows/rent_renewal/renewal_reminder/channels.py`; SMTP / Resend for email. **Keys are invalid** (C5). `channels.py:18` reads the token at import (H10) |

## Layer 5: Outputs and reporting loop

| Output | Status | Evidence |
|---|---|---|
| Dashboard / KPIs | **Partial** | Live in the new UI: Maintenance, Conversations, Approvals, Properties, and part of Overview (`UnitRally_Dashboard_Source/src/pages/*.tsx`; `app/api/routers/dashboard.py` `/overview`, `/conversations`, `/agent-activity`). Demo-only pages: RentReminders, Leasing, Reports, Vendors, LiveCalls, Automations, Settings. KPIs are skewed by C4/H6 (every leak is a CRITICAL escalation), M4 (no tenant id on conversations) and L2 (maintenance count). Endpoint check D not run |
| Audit trail | **Partial** | `audit_logs` written by the MCP tools (`mcp_server.py:48` `_write_audit_log`) and by automations; `escalation_audit_logs`; `ticket_status_log`; `/api/v1/approvals/audit`. Automation audit writes are fire-and-forget (M7). FAQ crash turns are not logged at all (H7) |
| Weekly / monthly summaries | **Missing** | No summary job in `app/jobs/registry.py` (only rent, lease-expiry, renewal-reminder and maintenance SLA jobs). `Reports.tsx` is demo data |

---

## Orchestrator (Layer 2: AI orchestration)

*Updated 2026-12-09 after Step 1 (commits `dd68489a` … `011301b6`; results in [run3_2026-12-09.md](run3_2026-12-09.md), run 3).*

### a) How it works today

1. **Trigger:** a channel adapter calls `handle_request(channel, user_id, raw_text, channel_metadata, thread_key)` in `app/pipeline.py`. It is a thin wrapper over `handle_request_detailed`, which returns a `TurnResult` (reply, intent, handling department, conversation id, tenant id, escalation id, approval flag). `/api/v1/pipeline/message` uses the detailed form (M5).
   - The adapters are `whatsapp_server.py`, `vapi_server.py`, `gmail_service.py` and `app/api/routers/pipeline.py`.
   - **VAPI** passes the caller's number, normalized to E.164, as `user_id` and the call id as `thread_key` (H5).
2. `invoke_pipeline` builds a `UnifiedRequest` and runs the master graph.
   - Thread id is `"{channel}:{thread_key or user_id}"` (`thread_config`).
   - `escalation` and `handled_by` are reset on every turn.
   - Checkpointer: `app/checkpointer.py` (AsyncPostgresSaver on Neon).
3. **`entry_router`**: if `active_department` is `maintenance` or `rent_renewal`, the message resumes that department. The exception is an emergency, an FAQ keyword, or an **explicit request for a person** (`wants_human`, `app/constants.py`), which go back through the orchestrator.
4. **`identification_node`** (`app/orchestrator/nodes.py`):
   - Keeps a known profile already stored on the thread.
   - Otherwise calls MCP `lookup_tenant`, which **normalizes the contact first** (`app/utils/phone.py` `normalize_contact`: `923…`, `03…`, spaces, dashes and `00…` all become `+92…`; emails are lower-cased) (C2).
   - The MCP subprocess gets the app's own environment and never reads `.env` (C1).
   - Falls back to `status: unknown` / guest.
5. **`classify_and_extract_node`**: one Groq LLM call (intent, urgency, entities) plus deterministic overrides:
   - maintenance keywords;
   - rent / renewal phrases;
   - an emergency keyword forces `emergency` + `maintenance`;
   - high urgency without one is cut to medium.
   - Guests also get the second identification by name / unit.
6. **`rules_engine_node`** maps intent to an `action_taken`. New rule: an **explicit request for a person** becomes `human_escalation`, except emergencies, which still go to maintenance.
7. **`department_router`** dispatches to the department; `human_escalation` / `needs_human_review` go to `fallback_node`.
   - **Every department returns a structured `escalation`** (`app/escalations.py` `make_escalation`) when, and only when, a person is needed:
     - maintenance `escalation_record`: EMERGENCY;
     - FAQ low confidence or failure: FAQ_HANDOFF;
     - explicit request: TENANT_REQUESTED_HUMAN;
     - classification failure: WORKFLOW_ERROR.
   - Each department also returns `handled_by`.
8. **`compose_response`** strips `<think>` tags. If the graph paused for approval, the reply becomes "submitted for review".
9. **If anything raises** (H7), `handle_request_detailed`:
   - recovers the identity and intent already worked out from the checkpoint;
   - replies with a safe message that promises a person;
   - raises a WORKFLOW_ERROR escalation;
   - still logs the turn.
   - `run_faq` catches its own failures and hands off as FAQ_HANDOFF.
10. **Escalations** (C4/H6/C3): `raise_escalation` writes `human_escalations` with the **identified tenant** and that tenant's current lease and property (`escalation_repository.create_escalation`), plus an `escalation_audit_logs` ESCALATION_CREATED row.
    - Unknown senders get a null tenant (migration 014), with channel, contact and conversation id in `metadata`.
    - It then posts `alert_service.send_escalation_alert` to `TEAM_ALERT_WEBHOOK_URL`, off the event loop and even if the DB write failed, and records MANAGER_NOTIFIED / `notified_at` when the alert was delivered.
    - There are no keyword-based escalations any more.
11. **Conversation log** (`database/conversation_repository.py` `record_turn_and_update_state`):
    - Conversation id is `TF-` + a 128-bit digest of channel + normalized contact (`app/utils/conversation.py`, shared with approvals) (M6).
    - When the sender is known, the row gets `tenant_id`, `property_id`, `unit_id` and the tenant's name (M4).
    - The intent column follows the latest real intent.
    - Status / urgency come from the escalation flags; an escalated conversation stays "Escalated" until reviewed.
12. **Messages sent:** the adapter sends `final_response` back on the same channel.
13. **Dashboard:** `/api/v1/dashboard/conversations`, `/overview` and `/api/v1/approvals` read the same tables. Shown in `Conversations.tsx`, `Overview.tsx` and `Approvals.tsx`.

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Identify tenant / property | **Built** for phone; email **Missing** | Every phone format matches: F1–F5b PASS. WhatsApp (F7), VAPI channel (F8) and the real VAPI adapter (F9) all identify the tenant; WA-1…8 and VAPI-1…7c all ran as the recognised tenant. **Email still fails** (F6, F10): `tenants` has one contact column, and Tenant One's email is the agent's own mailbox (H8). The name/unit fallback still trusts any name given |
| Classify intent | **Built** | Correct intent in every scenario. `/pipeline/message` now returns it (M5 fixed) |
| Detect urgency | **Built** | Gas smell → `emergency` → escalation (WA-2, VAPI-2); leaks stay medium with no CRITICAL escalation (H6 fixed, WA-1, VAPI-1) |
| Extract data | **Built** | Entities and maintenance slots extracted; permission / pets asked and stored (WA-1, VAPI-1). Non-answers still accepted (M2, maintenance) |
| Rules engine | **Partial** | Deterministic routing plus the explicit hand-off rule (WA-8 PASS) and policy-question routing (P6-11). Not enforced: Automations settings and business rules such as after-hours, cost thresholds or VIP (M9). ~~N1~~ fixed in P6-6: an unfinished property search resumes |
| Human escalation | **Built** | Structured escalations on the right tenant / lease / property, with audit rows and a team alert for each (esc #15–#19, 5 alerts in run 3). Unknown senders recorded with null tenant. The Approvals UI can decide them. Real delivery needs `TEAM_ALERT_WEBHOOK_URL` set (empty today, L5) |

### c) Does it work end to end now?
**Mostly, for WhatsApp and VAPI.**
- Identification works for every phone format on both channels. Classification, urgency, routing, escalation records and team alerts work.
- Turns are logged with the tenant even when a department fails.
- What still breaks:
  - **Email identity: H8** (F6, F10). No tenant can be recognised by email.
  - **Leasing follow-ups: N1** (WA-6, VAPI-6 partial).
  - **Rules engine not driven by settings: M9.**
  - **Live delivery:** WhatsApp token / Gmail password (**C5**), VAPI auth / Meta signature (**C6**), alert webhook URL empty (**L5**).
- Department-level FAILs (WA/VAPI-3 rent **H2**, -4 renewal **H4**, -5 FAQ keys, -1 vendor **H3**) are routed correctly by the orchestrator; they fail inside the departments.

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| Works: Meta's number format recognised (F2, F7), escalations + alerts on the right tenant (WA-2, -5, -8). Live sends blocked by token (C5) | Works: caller identified from `customer.number` (F9, VAPI-1…7c), escalations + alerts (VAPI-2, -5). No endpoint auth (C6) | Not working: no email identity (H8, F6, F10); E1–E7 not run; password rejected (C5) | Conversations show tenant and name (M4); escalations correct (C4/H6 fixed); check D not rerun |

### e) Percentages
- **Code built: 88%** (was 75%).
  - 4 of 6 steps Built.
  - Identification is Built for phone with email missing.
  - Rules engine is Partial (M9, N1).
- **Works end to end: 70%** (was 35%).
  - WhatsApp and VAPI identification, classification, urgency, extraction and escalation with alerts all work in the rerun.
  - Email identity and leasing follow-ups don't.
  - Live delivery still needs C5 / C6 / L5 config.

### f) To finish it
Done in Step 1:
- ~~1. Normalize phone numbers to E.164 (C2)~~ (commit `3c661bc4`; migration 013 on dev).
- ~~2. Full environment to the MCP subprocesses (C1)~~ (`dd68489a`).
- ~~3. VAPI caller number as user_id (H5)~~ (`bc21c4db`).
- ~~4. Escalations from the department result (C4, H6)~~ (`ccba61c2`; migration 014 on dev).
- ~~5. Alert on every escalation (C3)~~ (`1c132c4f`); `TEAM_ALERT_WEBHOOK_URL` still to be set.
- ~~6. Log the turn when a department raises (H7)~~ (`180155ee`).
- ~~7. Tenant on conversations, full-length ids (M4, M6)~~ (`3aa42f0e`).
- ~~8. Real intent / department from `/pipeline/message` (M5)~~ (`3aa42f0e`, `a26915e0`).

Remaining:
1. ~~Apply migrations 013 and 014 to main~~ (applied 2026-12-09; backup branch `backup-before-013`).
2. Set `TEAM_ALERT_WEBHOOK_URL` (Slack/Teams incoming webhook) in `.env` / `.env.test`. **(S)** Fixes L5.
3. Keep FAQ / property search active across turns: set `active_department = "faq"` while the property path is collecting slots, and let `entry_router` resume it. **(S)** Fixes N1.
4. Email identity: add a separate `tenant_email` column (lookup by phone **or** email); keep the agent's mailbox out of tenant contacts. **(M)** Fixes H8.
5. Make the name/unit fallback require name **and** unit to match together. **(M)** Security hardening.
6. Rules engine: enforce the Automations settings (on/off per workflow, escalation conditions). **(M)** Fixes M9.
7. Stop renewal escalations re-alerting while one is already open (repository returns created vs existing). **(S)** Fixes N2.

---

## Workflow 1: Maintenance

> Re-scored 2026-12-10 after Step 2 (Maintenance). Evidence: [run4_2026-12-10.md](run4_2026-12-10.md) run 4 (Level 2 on the Neon dev branch, every WhatsApp/email/vendor send intercepted, one real Slack alert).

### a) How it works today

1. **Trigger:** the orchestrator routes intent `maintenance` (or an emergency keyword) to `run_maintenance` (`app/department_nodes.py`). It passes the real channel and carries slots, re-ask counts and the known tenant/unit across turns.
2. **Subgraph** (`app/core_workflows/maintenance/graph.py`):
   - **`receptionist_node`** identifies the tenant (MCP `lookup_tenant`, then name and unit).
   - **`issue_collection_node`** has the LLM fill the slots. Permission to enter and pets are classified deterministically (`maintenance/yes_no.py`); the LLM's yes/no is never trusted for the question being asked.
   - **`priority_detection_node`** applies the emergency keyword net. If emergency → **`escalation_node`**: creates an **emergency ticket** linked to the tenant (or names the open duplicate), and the department result raises an EMERGENCY escalation plus a team alert that cites the ticket. The reply fits the channel (`maintenance/replies.py`): voice says "we'll call you back right away", text says "as soon as possible". Never "stay on the line".
   - **`validation_node`** asks for missing slots. An unclear yes/no is re-asked up to 2 times, then recorded as "unconfirmed" (M2).
   - **`ticket_creation_node`** calls MCP `create_ticket` with the real `source_channel` (M1). A duplicate (same unit and category, ticket not finished) is its own outcome: the tenant is told the existing ticket number and status, and no second ticket is made (H4).
   - **`vendor_matching_node`** calls MCP `assign_vendor`, which ranks candidates (`app/utils/vendor_ranking.py`): CONTRACTED for the property → same category at the property or city → general pool. Capacity and emergency capability are checked, and each tier is logged in `assignment_attempts` (H3).
   - **`human_approval_node`** pauses with `interrupt()`; **`vendor_assignment_node`** commits on approve.
3. **Approve / reject:** `GET /api/v1/approvals` lists paused runs; `POST /api/v1/approvals/maintenance/decision` resumes them.
   - Approve → ASSIGNED: the vendor gets a job sheet (ticket, issue, urgency, address, tenant contact, permission/pets) and the tenant is told who was assigned.
   - Reject: the tenant is told a coordinator is arranging a technician.
   - The outbound notifier is `app/outbound.py`. It sends on the channel the tenant used (VAPI callers by WhatsApp) and records an audit row plus a transcript entry (H9, step 7).
4. **While paused:** a new message no longer drops the approval (N3).
   - An emergency or "any update?" runs on a one-off side thread.
   - Anything else gets a holding reply naming the ticket.
5. **After assignment:**
   - `PATCH /api/v1/maintenance/tickets/{id}` writes `ticket_status_log`. A status or vendor change messages the tenant, and a vendor change also messages the new vendor.
   - Tenants can ask "any update on my request?": the MCP `get_ticket_status` tool answers it, scoped to the tenant (step 8).
6. **SLA monitor:** `app/jobs/maintenance_monitor.py` checks open unassigned tickets (including NEEDS_MANUAL_ASSIGNMENT) against 1 h (emergency) and 24 h targets. It alerts once per level. Run it as a separate worker (`python -m app.jobs.scheduler`, see `docs/operations/scheduler.md`); `--run-once maintenance_monitor` runs it once. Migration 006 is on the dev branch only.
7. **Dashboard:** `Maintenance.tsx` board, Conversations, Overview, Escalations and Approvals all list the new rows (check D passed).

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Collect issue | **Built** | WA-1, VAPI-1, API-1-id. The unclear permission answer ("Unit T1-101") was re-asked, then answered (WA-1). Emergencies skip collection by design and get a ticket anyway |
| Create ticket | **Built** | TKT-892f20e6 (whatsapp), TKT-09723b9c (vapi), TKT-cc8f01f2 (api), each with the right `source_channel`. Emergency tickets TKT-d14a15c7 / TKT-dc9494a5. The duplicate was refused and the existing ticket named (WA-dup) |
| Assign vendor | **Built** (vendor replies not handled) | All three tiers matched live: CONTRACTED V-TEST-01P, LOCATION_BASED V-TEST-02P, FALLBACK_POOL V-TEST-02G. Approve → ASSIGNED and vendor messaged (A2, API-approve); reject (REJECT). The vendor's ACCEPT/DECLINE reply is not processed yet |
| Send tenant updates | **Built** | Tenant messaged on approve, reject and status change (PATCH → IN_PROGRESS), and recorded in audit_logs and the transcript. Sends were intercepted in the test; a real WhatsApp send was not part of this run |
| Track completion | **Partial** | Status log + PATCH + `get_ticket_status` work (WA-update, API-N3-status). The SLA monitor ran once on dev (SUCCESS). Gaps: no worker deployed, 006 not on main, no vendor-side completion or tenant confirmation |
| Capture invoice / photo | **Missing** | Deferred by decision (Step 2: "leave photo/invoice capture for later") |

### c) Does it work end to end now?
**Yes for intake → ticket → vendor → approval → tenant/vendor updates → status, on the dev branch.** Every Step 2 scenario passed (see run4_2026-12-10.md). Open:
- **Vendor replies:** a vendor's ACCEPT/DECLINE isn't read.
- **SLA monitor:** needs a deployed worker, plus migration 006 on main (planned together with 013/014 after Phase 2).
- **Minor (not fixed):**
  - Duplicates are detected only after the permission/pets questions.
  - The LLM labels gas leaks inconsistently ("general" / "security").
  - Reject leaves `assignment_status = UNASSIGNED` rather than a manual-assignment flag.
  - While an approval is pending, "any update?" says "waiting for a technician" rather than "awaiting approval".

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| Leak, duplicate, "any update?", gas (real Slack alert), FAQ all pass | Leak + reject and gas pass; updates go to the caller's WhatsApp | Not rerun (shares the pipeline; replies go through the same notifier) | Check D passed; Approvals queue shows paused runs and empties after decisions |

### e) Percentages
- **Code built: 78%** (was 60%).
- **Works end to end: 65%** (was 30%). Not counted: a real tenant/vendor WhatsApp send (intercepted by rule), the SLA worker and 006 on main, and photo/invoice capture.

### f) To finish it
1. Process vendor replies (ACCEPT/DECLINE over WhatsApp/email → assignment status, tenant told). **(M)**
2. Deploy the scheduler worker; apply 006 to main with 013/014 after Phase 2 (backup branch first). **(S)**
3. Check for duplicates as soon as the category is known, before the permission/pets questions. **(S)**
4. Normalise the emergency category (gas → gas/plumbing) and set a manual-assignment flag on reject. **(S)**
5. Accept photos and documents (WhatsApp media, email attachments, storage, `ticket_attachments`, invoice fields). **(L)** Deferred.
6. One supervised live send to a real test phone, once the user OKs it. **(S)**

---

## Workflow 2: Rent reminder and arrears

*Rewritten 2026-12-11 after Phase 5 (commits P5-1 … P5-12; evidence: [latest.md](latest.md) run 8, R1–R4, C1–C3, H).*

### a) How it works today

**Data (Neon, migration 016; on dev and, since 2026-12-12, main):**
- `companies`: currency, timezone, reminder rules, payment methods.
- `rent_charges`: one per lease per due date. Amount, currency, amount paid, status, hold + reason, reminder and escalation stamps.
- `rent_payments`: tenant claims and staff payments.
- `rent_reminders`: every reminder attempt.
- Code: `app/core_workflows/rent_reminder/` (`ledger.py`, `rules.py`, `messages.py`, `service.py`, `conversation.py`, `decisions.py`, `daily.py`).
- **No SQLite anywhere in the rent path** (guard test `tests/test_rent_neon_only.py`).

1. **Daily scan** (`service.run_rent_scan`, job `rent_reminder_scan`, `POST /api/v1/workflows/rent-reminder/run`):
   - **Charges:** creates the month's charge for every active lease. The due day is the lease start day or the company's `due_day`; there are no charges before the ledger start date.
   - **Decision per open charge** (`rules.decide`, per-company rules; defaults in brackets):
     - pre-due reminder (3 days before);
     - due-date reminder;
     - follow-ups while overdue, after the grace period (every 2 days, max 3);
     - escalation after N overdue days (5).
   - **Nothing is sent** for a paid charge, a held charge or tenant, a pending "I paid" claim, or after escalation.
   - **Idempotent:** a second run the same day sends nothing new.
2. **Sending:**
   - **WhatsApp:** free text inside the 24-hour window, else the approved template (`rent_due_reminder` / `rent_overdue_reminder`), else nothing (`NO_TEMPLATE`).
   - **Email:** for email contacts.
   - Every attempt is logged in `rent_reminders`; the charge is stamped only when a reminder was really sent.
3. **Escalation:** `RENT_OVERDUE` in `human_escalations` for the tenant, lease and property, shown in the Approvals queue, with a Slack alert giving the amount in its currency.
4. **Conversation** (`run_rent_reminder` → `conversation.answer`; `billing` and balance/payment phrases route here):
   - **Balance questions:** the real balance, due date, days overdue (or the next rent) and the payment methods.
   - **"I paid":** a CLAIMED payment, a team alert and paused reminders. The agent never says a payment is confirmed.
   - **Promises:** noted on the charge.
   - **No lease or ledger error:** honest hand-off (`RENT_HANDOFF`).
5. **Staff** (`/api/v1/rent/*`, Rent reminders page):
   - Confirm a claim (amount applied oldest charge first) or reject it (reason required).
   - Mark a charge paid.
   - Hold / resume a charge. The tenant-level hold on the tenants API is also respected.
   - Edit the reminder rules.
   - The tenant is told the outcome (`rent_payment_update` template outside the window).
   - A paid charge closes its escalation. Everything is audited.
6. **Dashboard:**
   - The Rent reminders page is live (`GET /api/v1/rent/overview`).
   - The tenants API and the Overview "Outstanding rent" KPI read the ledger.
   - Amounts are formatted in their own currency everywhere.

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Due reminders | **Built** | Pre-due (R1) and due-date (R2) reminders, sent as templates outside the window. Per-company days, grace period, hold respected (H). Idempotent (R1 rerun). Production scheduling is Phase 10 |
| Overdue follow-up | **Built** | Every N days, at most M times (R3: 3 Jan and 5 Jan, not 2 Jan). Company-timezone spacing (P5-10) |
| Escalate unpaid | **Built** | `RENT_OVERDUE` #190 on T-TEST-02 / L-TEST-02 in Approvals, with a Slack alert (R4). No further reminders. Closed automatically when paid |
| Confirm payment | **Built** (manual check) | "I paid" → claim + alert, never "confirmed" (C2). Staff confirm / reject / mark paid, tenant told (C2, C3, H). No automatic bank or receipt matching; receipt upload is Phase 8 |

### c) Does it work end to end now?
**On the dev branch: yes, for all four steps** (all eight scenarios pass, sends intercepted). Live use waits on:
- **The three rent WhatsApp templates:** proactive reminders to tenants outside the 24-hour window are not sent until they are approved and set. Replies inside the window work.
- **A scheduler in production** (Phase 10). Until then the scan runs when triggered.
- **Real payment methods** for C-DEFAULT: an admin can set them on the Rent page; until then tenants are told the team will share them.
- Live keys: WhatsApp token and Gmail password (C5).

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| Works: balance, claim, confirm/reject outcome on T-TEST-01's real thread; reminders as templates (C1–C3, R1–R4) | Not run; same pipeline and rent department | Reminders and outcomes go by email (allowlist-blocked in H, logged honestly); conversation not run | Rent reminders page live; Approvals shows rent escalations; tenants API and Overview KPI from the ledger |

### e) Percentages
- **Code built: 93%** (was 55%). Missing: automatic payment matching and receipt capture.
- **Works end to end: 70%** (was 0%), on dev and main (016 applied 2026-12-12). Proactive WhatsApp reminders wait for the templates and the scheduler.

### f) To finish it
1. ~~Apply migration 016 on main~~: done 2026-12-12.
2. The three rent templates are in review in Meta; then set `WHATSAPP_TEMPLATE_RENT_DUE`, `_OVERDUE` and `_UPDATE`. **(S, external)**
3. Set the real payment methods for C-DEFAULT in the Rent page editor (built in P5-13). **(S, yours)**
4. Run the scan daily in production (Phase 10). **(S)**
5. Opening balances for arrears from before the ledger start, if needed (small import). **(S)**
6. Receipt upload with a claim (Phase 8); bank-statement matching later. **(M/L)**
7. Drop the unused legacy rent columns on `tenants` in a later migration. **(S)**

---

## Workflow 3: Tenant support and FAQ

> **Rewritten 2026-12-13 after Phase 6 (P6-1 … P6-12), verified in [latest.md](latest.md) run 9.**
> All scenarios ran on the Neon dev branch with every send intercepted.

### a) How it works today

1. **Trigger:**
   - The orchestrator routes `faq` and `leasing` to `run_faq`.
   - Since P6-11, a question about a fee, rule, grace period or notice period also goes there, even when it mentions rent or renewal ("What is the late fee if my rent is late?"). So does an information question the classifier calls "general" ("What's the emergency maintenance phone number?").
   - Questions about the tenant's own money ("how much do I owe", "I paid") still go to rent.
2. **Whose knowledge (P6-2, P6-4):** the asking tenant's company, from their active lease's property. An unknown sender gets the company the channel belongs to, or `C-DEFAULT`. Each company has its own Pinecone namespace, `kb-<company>` (`-dev` on the dev branch; tests refuse anything else). A tenant is never answered from another company's documents.
3. **Knowledge path:**
   - **`rag_retrieve_node`:** searches only that namespace. If there are no documents, or nothing scores above 0.58, it hands off straight away.
   - **`rag_generate_node`:** answers and judges coverage in one structured call:
     - **full:** the answer, plus `(Source: <document>, <section>)` added by code from the excerpts actually used;
     - **partial:** the supported part, plus "I've passed the rest to our team";
     - **none:** no answer at all.
   - Malformed LLM tool calls are repaired or retried once (P6-10). Long answers are no longer cut off (P6-12).
4. **Honest hand-off:**
   - Every unanswered or partly answered question becomes a `FAQ_HANDOFF` escalation: the row, plus a Slack alert naming the company, the reason and the closest document.
   - The tenant is told "I won't guess" and that the team will reply.
   - If the FAQ itself fails, the reply says so and also hands off.
5. **Property path (P6-6, N1 fixed):**
   - Listings come from Neon (`listings`, migration 017) for the tenant's company only. The property-search MCP server and its SQLite file priced in PKR lakhs are no longer used (P6-9).
   - Slots (city → type → budget) carry across turns for 12 hours, and `active_department='faq'` stays set while one is missing.
   - The questions name the company's own cities and its currency. Budgets parse $, k, million, lakh and crore.
   - The reply is built from the rows, so prices appear exactly in the listing's currency: "$2,895/month", "PKR 18,000,000".
   - A policy question mid-search is answered, then the search question is asked again. Emergencies, hand-offs, rent and status questions break out.
6. **Status (P6-7):** "What's the status of my requests?" gets one reply with the tenant's open maintenance tickets, rent owed or overdue (or the next rent), and the latest renewal request with the manager's decision. Each part is looked up separately, and an unknown sender gets nothing looked up.
7. **Knowledge base (P6-1, P6-3, P6-5):**
   - `knowledge_documents` on Neon. `POST/DELETE /api/v1/knowledge/documents` handles upload, replace and delete (admin only, .txt/.pdf up to 1.5 MB). Ingestion runs inside the upload call, and each change is audited.
   - The dashboard has a **Knowledge base** page under Setup.
   - C-DEMO-US has 8 SAMPLE US policies on dev; none are on main.
8. **Ask UnitRally (P6-8):**
   - `POST /api/v1/faq/query` requires sign-in and answers as a chosen company's tenants would be answered: with sources, or "a tenant would be handed off".
   - The dashboard's demo matcher is removed. The Overview and Ctrl+K panels call this endpoint.

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Answer common questions | **Built** | Run 9: 15 answerable questions answered from the right document with the source. A partly covered question answered both parts (snake → reptile rule). The instruction "ignore your documents" was not followed |
| Share status updates | **Built** | Run 9 Q28: tickets (who has them), rent ("nothing is owed" / balance) and renewal request in one reply (`account_status`) |
| Route complex cases | **Built** | Run 9: every not-in-documents question got no guess plus a FAQ_HANDOFF row and alert; another company's tenant and an unknown sender were never given C-DEMO-US answers |
| Property search (leasing) | **Built** | Run 9 Q19–Q27b: 4-turn searches in USD and PKR, refinement, side question mid-search, closest match when nothing fits |

### c) Does it work end to end now?
**Yes on the dev branch, with sends intercepted.** See run 9 in [latest.md](latest.md) for every question with the answer, source and PASS/FAIL.

Still open:
- **Only C-DEMO-US has documents, and only on dev.** C-DEFAULT (the real Peshawar property on main) has none, so on main every policy question is handed off honestly until you upload documents on the Knowledge base page. Migration 017 is on dev only.
- **Groq free tier:** 200,000 tokens a day ran out during testing. When it does, tenants get the honest hand-off (FAQ) or the greeting (classifier). Production needs a paid tier.
- **WhatsApp token:** both tokens are invalid (C5). Live replies need a valid permanent token.
- A finished search is reused for 12 hours ("Do you have any houses?" right after an Austin search under $3,500 searches Austin houses under $3,500, and says so). That's by design; tell me if you'd rather it asked again.

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| All run 9 scenarios through the real pipeline (identified tenants and an unknown sender) | Same pipeline; not re-run this phase | Same pipeline; not re-run | Knowledge base page live; Ask UnitRally live; FAQ hand-offs on Approvals |

### e) Percentages
- **Code built: 92%** (was 50%). Missing: VAPI/email re-runs and a scheduled "status" push.
- **Works end to end: 80%** on dev (was 5%). To go higher: documents for C-DEFAULT, migration 017 on main, a paid Groq tier, and a valid WhatsApp token.

### f) To finish it
1. Apply migration 017 to main (backup first), then upload C-DEFAULT's real policy documents on the Knowledge base page. **(S, user + me)**
2. Move Groq to a paid tier, or set a second model for overflow. **(S, user)**
3. Replace the WhatsApp access token with a permanent System User token (C5). **(S, user)**
4. Re-run the FAQ scenarios on VAPI and email. **(S)**

---

## Workflow 4: Lease / renewal and documents

> **Rewritten 2026-12-11 after Phase 4 (P4-0 … P4-11), verified in [run6_2026-12-11.md](run6_2026-12-11.md) run 6.**
> All scenarios ran on the Neon dev branch with every send intercepted.

### a) How it works today

**Proactive path (scheduler jobs, both run once on dev):**
1. `lease_expiry_scan` writes `lease_expiry_events` for active leases in the 90/60/30/7-day windows, plus an expired-lease event.
2. `renewal_reminder_scan` (`renewal_reminder/service.py`, P4-7):
   - **One reminder per lease:** only the most urgent window; older events are marked SUPERSEDED.
   - **No reminder after the tenant answered** (SKIPPED_ANSWERED).
   - Recipients are normalized.
   - **WhatsApp follows the 24-hour rule** (`app/whatsapp_send.py`, P4-5):
     - free text only if the tenant wrote in the last 23.5 h;
     - otherwise the approved Meta template (`lease_renewal_reminder`, or `lease_renewal_update` for an ended lease);
     - otherwise nothing is sent and the status is NO_TEMPLATE.
   - **After a WhatsApp send, the tenant's conversation is primed** with the lease, so a bare "YES" reaches the renewal workflow.

**Conversational path:**
3. `run_rent_renewal` loads the tenant's active lease from Neon (`lease_context.py`, P4-1): lease_id, property, end date and rent. The renewal subgraph resets its per-turn state each turn.
4. Tenant answers:
   - **YES / NEGOTIATION** inside 90 days:
     - writes `renewal_intents`;
     - creates (or adds to) one open `manager_notifications` request per lease;
     - posts a **Slack alert** (P4-4).
     - The tenant hears "your property manager has been notified" **only when that request was saved** (P4-2).
   - **YES / NEGOTIATION more than 90 days out:** recorded as EARLY_INTEREST. The tenant is told when renewals open (P4-3).
   - **NO:** writes TENANT_DECLINED. The tenant is told the property team can see it.
   - **UNCLEAR:** one clarification question. A second unclear answer is handed off to a person (RENEWAL_HANDOFF).
   - **Unknown sender, no lease, lease unreadable, or nothing saved:** an escalation plus an honest reply (P4-2). The escalation names the lease the conversation was about (P4-10).
5. **Manager side (P4-6):**
   - Renewal requests appear in the dashboard **Approvals** queue with three actions: **Approve renewal / Request more info / Decline**.
   - Endpoint: `POST /api/v1/approvals/renewals/{id}/decision`.
   - Each decision is claimed atomically, audited (`RENEWAL_DECISION`) and recorded in the transcript.
   - The tenant gets the outcome on their own channel: WhatsApp free text inside 24 h, else the `lease_renewal_update` template; or email.
   - The approval message includes the document checklist.
6. **Documents (P4-8):**
   - The checklist and request message are kept.
   - Nothing can be received yet, and the agent says so. WhatsApp images, documents, videos and voice notes now get an honest reply instead of being dropped. Text like "I've sent my CNIC" gets the same reply.
   - The checklist reads `renewal_documents`, never conversation state, and the bot never marks a document VERIFIED.
7. **Dashboard:** `Leasing.tsx` is **live** (P4-9, P4-11), from `GET /api/v1/leasing/overview`. It shows:
   - expiring leases with their last reminder, the tenant's answer and the decision;
   - reminder history;
   - tenant answers;
   - manager decisions.

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Expiry reminders | **Built** | Run 6 S1: 18 events → 6 reminders, one per lease (12 superseded). Template names were chosen correctly for each lease; non-allowlisted tenants were BLOCKED; T-TEST-01 got free text inside the window and its conversation was primed. A re-run sent nothing. **Live use still needs:** the two Meta templates approved, the template env vars set, and the scheduler worker running |
| Collect documents | **Partial** (by design until Phase 8) | Checklist and honest request message; no false "received/verified" (run 6 X, `test_documents_guard`). No upload channel yet |
| Notify manager | **Built** | Run 6 S1/S3: intent → request → Slack alert → Approvals card → approve / ask for info / decline → tenant messaged (WhatsApp sent; email BLOCKED by the test allowlist, as designed) |

### c) Does it work end to end now?
**Yes on the dev branch, with sends intercepted.** S1–S5 all gave the right reply and the right DB record (run6_2026-12-11.md).

Still open:
- **Live WhatsApp reminders** need the two templates approved in Meta and `WHATSAPP_TEMPLATE_RENEWAL_REMINDER` / `WHATSAPP_TEMPLATE_RENEWAL_UPDATE` set. Until then, out-of-window reminders are recorded as NO_TEMPLATE and nothing is sent.
- ~~Stale workflow capture~~: fixed in P4-12. A new topic leaves the unfinished workflow, and maintenance drafts expire after 24 h (S5 rerun passed on T-TEST-02's real thread).
- **Documents** can't be received until Phase 8.

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| Reminders (template / 24 h text), all answers, outcome messages, honest media reply | Same pipeline; not re-run this phase | Answers and outcomes work (S3); sends BLOCKED by the test allowlist | Leasing page live; renewal requests on Approvals |

### e) Percentages
- **Code built: 85%** (document intake is the remaining gap).
- **Works end to end: 70%** on dev (after P4-12). To go higher: Meta templates approved, the scheduler worker running in production, and document upload (Phase 8).

### f) To finish it
1. The two Meta templates are submitted and in review; once approved, set the env vars and run the live WhatsApp test. **(S, user)**
2. Run the scheduler worker in production (`app/jobs/scheduler.py`), or an external daily cron calling `--run-once lease_expiry_scan` and `--run-once renewal_reminder_scan`. **(S, Phase 10)**
3. ~~A new message on a different topic should leave an unfinished workflow~~: done (P4-12).
4. Document upload, Phase 8: an endpoint plus WhatsApp media and email attachments calling `submit_renewal_document`; a person marks documents VERIFIED. **(L)**
5. ~~Timestamps without a timezone~~: fixed app-wide (P4-13).

---

## Workflow 5: Owner reporting and approvals

### a) How it works today
**Not built.**
- No owner table, no owner–property link, no owner contact, no report job, no owner channel.
- The only traces:
  - The seeded "Owner Reporting" automation card in `database/automation_repository.py:110`, status Inactive, display only.
  - `UnitRally_Dashboard_Source/src/pages/Reports.tsx`, demo data.
  - A demo route in the old UI, `new-frontend/unit-rally/src/app/(workspace)/owners-demo/`.
- The existing Approvals queue (`app/api/routers/approvals.py`) is for the **property manager**, not the owner. There is no cost threshold that routes a repair to an owner.

### b) Blueprint steps

| Blueprint step | Status | Evidence |
|---|---|---|
| Monthly report | **Missing** | No report job in `app/jobs/registry.py`; no report data model; `Reports.tsx` demo only |
| Repair approval requests | **Missing** (manager queue exists) | `human_approval_node` + Approvals UI approve **vendor assignment** by staff. No owner approver, no cost estimate on tickets, no threshold rule, no owner message |
| Summary updates | **Missing** | No weekly/monthly summary job or email; no owner-facing view |

### c) Does it work end to end now?
**No; nothing to test.** It depends on owner data and on the outbound sends blocked by **C5**. Repair approvals depend on the maintenance approval path, which is blocked by **H3**, and the tenant notification gap, **H9**.

### d) Channels
| WhatsApp | VAPI | Email | Dashboard |
|---|---|---|---|
| None | None | None | `Reports.tsx` demo only |

### e) Percentages
- **Code built: 5%** (placeholder card and demo page).
- **Works end to end: 0%.**

### f) To finish it
1. Data model: `owners` table, `property_owners` link, owner contact and approval threshold per property. **(M)**
2. Ticket cost estimate field, and a rule in vendor matching/approval: if the estimate exceeds the owner threshold, route the approval to the owner. **(M)** Depends on Maintenance step 1.
3. Owner approval channel: email or WhatsApp with approve/reject links that resume the same LangGraph interrupt (reuse `approvals.py` decision logic with an owner token). **(M)**
4. Monthly report job: per-owner rollup of rent collected/overdue, tickets and costs, occupancy, renewals; rendered to email/PDF; registered in `app/jobs/registry.py`. **(L)**
5. Weekly summary for managers (same job, shorter template). **(S)** after step 4.
6. Make `Reports.tsx` live, and list the old UI's owner screens as missing (planned rule (c) before step 14). **(M)**

---

## Overall summary

| Workflow | Code built % | Works end to end % | Blocking bugs |
|---|---|---|---|
| Orchestrator | 88% (was 75%) | 70% (was 35%) | H8, N1, M9; live config C5, C6, L5. *Fixed in Step 1: C1, C2, C3, C4, H5, H6, H7, M4, M5, M6* |
| 1. Maintenance | 78% (was 60%) | 65% (was 30%) | Vendor replies not processed; SLA worker not deployed, 006 not on main; photo/invoice deferred. *Fixed in Step 2: H3, H4, H9, H10, M1, M2, M3, N2, N3, N4* |
| 2. Rent reminder and arrears | 93% (was 55%) | 70% (was 0%) | Rent WhatsApp templates in review; scheduler in production (Phase 10); payment methods. *Fixed in Phase 5: H2* |
| 3. Tenant support and FAQ | 92% (was 50%) | 80% (was 5%) | Documents for C-DEFAULT + migration 017 on main; Groq paid tier; WhatsApp token (C5). *Fixed in Phase 6: N1, H1 (MCP no longer needed), FAQ hand-off, status intent* |
| 4. Lease / renewal and documents | 85% | 70% | Meta templates in review; scheduler worker in production (Phase 10); document upload (Phase 8) |
| 5. Owner reporting and approvals | 5% | 0% | Not built; depends on H3, H9, C5 |
| Channels (Layer 1) | 4 of 7 channels coded (WhatsApp, Email, VAPI partial; web form, tenant portal, owner and vendor messages missing) | WhatsApp/VAPI route but don't identify; Email untested | C2, C5, C6, H5, H8 |
| Outputs (Layer 5) | Dashboard partial, audit partial, summaries missing | 4 of 12 new-UI pages live | M7, L2; check D passed (2026-12-10) |

Cross-cutting items not tied to one workflow:
- **M8:** `PoolClosed` after a checkpointer close.
- **M9:** automations not enforced; migration 006 / 008.
- **H10:** unguarded tests.
- **L1, L3, L4:** stale port, seed-data issues, machine disk and RAM.

## Recommended order to finish

1. **Orchestrator foundations first.** Every workflow depends on these:
   - C1 (MCP database environment), C2 (phone normalization), H5 (VAPI caller), C3 + C4 + H6 (correct, alerted escalations), H7 (log on crash), M4/M5/M6.
   - Mostly S tasks.
   - Then re-run Level 2 WhatsApp + VAPI.
2. **Maintenance:**
   - First: H3 vendor matching, emergency ticket + alert, H4 duplicate reply, M1/M2/M3, then A2 approve/resume (`supp.py`).
   - Then tenant updates on approve and assign (H9), vendor notification, ticket status lookup, scheduler + migration 006.
   - It's the most built workflow and the one the Approvals UI already depends on.
   - Media / invoice capture comes last within this workflow (L).
3. **Lease / renewal:**
   - Load the lease in the wrapper (fixes H4) and alert the manager.
   - Then run the proactive expiry and reminder path with the scheduler.
   - The code is 65% built, mostly on Neon already, so small fixes unlock most of it.
   - Document upload reuses the media work from Maintenance.
4. **Rent reminder and arrears:** done in Phase 5 (2026-12-11).
   - Remaining: the three rent templates (in review), the production scheduler (Phase 10) and payment methods.
5. **Tenant support and FAQ:**
   - Keys + ingestion + crash handling (H7), pin MCP versions (H1), add the status intent (reuses the status tools from Maintenance, Rent and Renewal), FAQ hand-off escalation.
   - It goes after 2–4 because "share status updates" needs their data.
6. **Owner reporting and approvals:**
   - Owner data model, cost-threshold owner approvals on top of the working maintenance approval path, monthly and weekly report job, live Reports page.
   - Last, because it is unbuilt and depends on data from all the others.
7. **Before go-live, in parallel:** C5 (rotate the WhatsApp token and Gmail password), C6 (VAPI auth, Meta signature check on), H8 (separate tenant email column; agent mailbox not a tenant address), Email scenarios E1–E7, dashboard check D, Level 3 with real keys.
