# Test Report: Elarion / UnitRally (2026-12-10, run 4b: Phase 2 polish; run 4 below)

## Run 4b: Phase 2 polish (before the live test)

**Scope:** the 4 polish items, then a rerun of WA-1, WA-2, WA-dup and VAPI-2.
- WA-1 was extended with "any update?" while paused, then a **reject**, so item 4 is shown live.

**Environment:** Neon dev branch (`.env.test`). Every WhatsApp send **and every team alert** was intercepted (no real Slack this time). Main database not touched.

**Commits** (one per fix, each with regression tests; full `langgraph_agent/tests` run before every commit):

| Commit | Item | Fix |
|---|---|---|
| `e98ac3ac` | 1 | Emergency number from the property's country: US/CA 911, UK 999, PK 1122, EU 112, AU 000, … Unknown or missing country → "call your local emergency services". New **migration 015** `properties.country` (dev only; P-TEST-01/02 set to PK). `lookup_property` returns city + country; a failed lookup falls back safely. No hard-coded 1122 left in replies |
| `d079fda4` | 2 | Emergency keywords pick the category deterministically: gas → **plumbing** (gas/plumbing contractor); fire/smoke/carbon monoxide → **safety**; flood/burst pipe → **plumbing**; sparks/shock/short circuit → **electrical**; no heat → **hvac**. Covers English, Roman Urdu and Urdu; every emergency keyword maps. The LLM value is only a fallback |
| `03c76def` | 3 | New `duplicate_check` node runs as soon as unit + category are known (once per unit + category), before permission/pets. New read-only MCP tool `find_open_ticket` shares one query with `create_ticket`, which still re-checks |
| `0dfbca93` | 4 | Reject writes **NEEDS_MANUAL_ASSIGNMENT** on the ticket, plus an audit row. New MCP tool `mark_needs_manual_assignment`, also used when committing an approved vendor fails; it never downgrades ASSIGNED. A matched vendor marks the ticket **PENDING_APPROVAL**, so "any update?" says "awaiting approval" |
| `1259fb3e` | 2 follow-up | An emergency is a duplicate only of another unfinished **emergency** of the same unit + category. Without this, a routine sink-leak ticket (plumbing) would have swallowed a gas leak (now also plumbing) |

**Level 1:** `langgraph_agent/tests` **458 passed**, 2 skipped (was 392). Root `tests/` unchanged (M8).

### Results

| Row | Expected | Result |
|---|---|---|
| **WA-1** leak | Ticket plumbing / whatsapp; V-TEST-01P CONTRACTED; ticket **PENDING_APPROVAL**; paused | **PASS**: TKT-c47f5626, `assignment_status` PENDING_APPROVAL, 1 interrupt |
| **WA-1-update** (paused) | Says "awaiting approval"; approval kept | **PASS**: "Here's the latest: ticket #TKT-c47f5626 is awaiting approval: our coordinator is confirming the technician (plumbing, reported 2026-12-10)." The interrupt is still pending |
| **WA-1-reject** | Ticket **NEEDS_MANUAL_ASSIGNMENT** in the DB + audit row; tenant told | **PASS**: ticket after reject: `NEEDS_MANUAL_ASSIGNMENT`. Audit "Ticket TKT-c47f5626 needs manual vendor assignment: coordinator rejected the proposed vendor V-TEST-01P". Tenant WhatsApp (intercepted): "…our coordinator is arranging a technician for it…" |
| **WA-dup** | Duplicate found **before** permission/pets | **PASS**: one turn, no question asked. "You already have a request open for this: ticket #TKT-c47f5626 needs manual assignment: our coordinator is arranging a technician. I haven't created a second ticket…" No new ticket |
| **WA-2** gas (WhatsApp) | Own emergency ticket, category plumbing, not a duplicate of the sink ticket; 1122 (property PK); text wording | **PASS**: TKT-b618fe72 plumbing / emergency / whatsapp; escalation #70 EMERGENCY / CRITICAL, alert intercepted. "…A member of the team will contact you as soon as possible. If anyone is in danger, leave the area now and call emergency services on 1122." |
| **VAPI-2** gas (phone) | Category plumbing; voice wording; 1122 | **PASS**: TKT-3b66bb44 plumbing / emergency / vapi; escalation #71. "…A member of the team will call you back right away. If anyone is in danger, … call emergency services on 1122." |

In run 4 the LLM labelled the same gas leak "general" (WhatsApp) and "security" (VAPI); both channels now give **plumbing**.

Other countries are covered by the Level 1 tests (911 / 999 / local-services default through `escalation_node` with a mocked property).

**Notes**
- WA-1's urgency came out "high" this run (LLM; "medium" in run 4). Urgency is still LLM-judged for non-emergencies.
- Escalation ids jumped (#48 → #70) because Level 1 dev-branch tests also create escalations.
- **Migration 015** is on dev only. It goes to main with 006 (and the 013/014 re-check) after Phase 2, with a backup branch. On main every property starts with no country, so replies say "local emergency services" until a country is set: existing Lahore/Peshawar properties need `country = 'PK'`.

**Test data added on dev:** TKT-c47f5626 (needs manual assignment), TKT-b618fe72 and TKT-3b66bb44 (open emergencies), escalations #70 and #71. Earlier open test tickets were set to CLOSED in prep.

---

# Run 4 (2026-12-10, after Step 2: Maintenance)

**What was tested:**
- Level 1: the automated tests.
- Level 2 rerun from the Step 2 plan:
  - WhatsApp and VAPI scenario 1 (leak) and 2 (gas).
  - Pipeline API 1-id, A1, A2 (approve → vendor assigned → tenant and vendor notified) and a reject case.
  - A duplicate leak and an "any update?" case.
  - The paused-approval check (N3).
  - The FAQ check ("Can I keep a cat?").
  - Dashboard check D.

**Environment:** the **Neon dev branch** (`langgraph_agent/.env.test`, host ep-icy-night).
- Every WhatsApp, email and vendor send was intercepted.
- **One exception, at the user's request:** the team alert for the WhatsApp gas scenario went to the real Slack webhook.

**Previous report:** run 3 (2026-12-09) is kept, unchanged, in [run3_2026-12-09.md](run3_2026-12-09.md).

**Step 2 commits** on branch `new-frontend`, one per fix, each with a regression test:

| Commit | Fix |
|---|---|
| `50dea801` | H10: WhatsApp/Resend keys read at send time; both test folders load `.env.test`, refuse the main DB and block WhatsApp/email/Slack/VAPI sends |
| `89ecbcaa` | N2: renewal escalations alert only when a new escalation is created |
| `c0424f14` | H3: vendor candidates ranked (contracted → same category at property/city → general pool); 4 test vendors on dev |
| `13228e9d` | Emergency path + M3: emergency ticket linked to the tenant; channel-appropriate reply |
| `0c58cc0e` | H4: duplicate is its own outcome; replies claim only what happened |
| `7c8729f7` | M1: real channel recorded on tickets |
| `e9f6db4b` | M2: unclear permission/pets answers re-asked (max 2), then "unconfirmed" |
| `f0332c18` | H9: tenant messaged on approve, reject, vendor assigned and status change |
| `7700fc7c` | Step 7: vendor messaged with the ticket details on assignment |
| `4a44eca0` | Step 8: `get_ticket_status` tool; "any update?" routed to it |
| `c18b74b1` | Step 9: migration 006 on dev; SLA monitor fixed and runnable; scheduler worker docs |
| `ba4cc69f` | **N4 (new, found in this run):** WhatsApp reply sent even if the console can't print it |
| `94b2466c` | **N3 (confirmed in this run, fixed):** a message on a paused thread no longer drops the vendor approval |

## Summary

| Area | Run 3 (2026-12-09) | Run 4 (now) |
|---|---|---|
| Level 1: `langgraph_agent/tests` | 254 passed, 1 failed (H10), 2 skipped | **392 passed**, 0 failed, 2 skipped (Gmail opt-in). 138 new tests |
| Level 1: root `tests/` | 35 passed, 1 failed (M8) | 35 passed, 1 failed (**M8, unchanged**: `test_emergency_flow_is_flagged` hits `PoolClosed` in the full run, passes alone) |
| Level 2 rows (13 scenarios + D) | Maintenance: intake only; no emergency ticket, no vendor match, A2 not run | **14 of 14 PASS** (N3 passed after its fix; the FAQ row passed on the third run, see notes) |
| Outbound sends | 16 WhatsApp + 5 alerts, all intercepted | **17 WhatsApp + 2 team alerts intercepted; 1 team alert sent to real Slack** (WA-2). Pinecone and Google embeddings let through for the FAQ check only |
| Main database | Not touched | **Not touched.** 0 `BLOCKED` events in any harness log. Only dev was read or written |

**Real Slack alert:** sent **2026-12-10 04:32:19 (UTC−08:00, machine time) = 12:32:19 UTC**.
- Webhook response: 2xx (`raise_for_status` passed → `DISPATCHED`).
- Message: `EMERGENCY #37: Emergency / From: Test Tenant One (T-TEST-01) via whatsapp / Property: P-TEST-01 / Test Tenant One: Emergency reported: I smell gas in the hallway (ticket TKT-d14a15c7) / Open the Approvals page to act on it.`

---

## Test setup and safety

**Configuration checks** (values never printed)
- `.env` and `.env.test` both parse cleanly (42 keys each, no python-dotenv warnings).
- The DB hosts differ, and `.env.test` points at ep-icy-night.
- `PINECONE_NAMESPACE` in `.env.test` still said `policy-docs` (same as main), so I set it to `policy-docs-dev`. That's the only line I changed.

**Database:** the harness loads `.env.test` first and patches psycopg so any connection to the main endpoint raises `BLOCKED`. The MCP subprocesses run the same guard.

**Outbound sends**
- `intercept.py` records and fakes every HTTP call (requests/httpx), SMTP and Resend. Only `api.groq.com` (LLM) is let through.
- **WA-2 only:** the `TEAM_ALERT_WEBHOOK_URL` host was allowed, then removed again in a `finally`.
- **FAQ check only:** `api.pinecone.io`, the `elarion-faq` index host and `generativelanguage.googleapis.com` were allowed.

**Memory:** the first attempt (one process) was killed by Claude Code for low system memory after 25 s. The rerun was split into 5 short foreground parts: wa1, wa2, faq, vapi, api.

**Test data on dev**
- Tenants: T-TEST-01 (T1-101, +923710151072, WhatsApp) and T-TEST-02 (T2-202, +923119051194, VAPI/API).
- Properties: P-TEST-01, P-TEST-02 (Lahore).
- Vendors:

  | Vendor | Category | Service area | Phone |
  |---|---|---|---|
  | V-TEST-01P | plumbing | contracted P-TEST-01 | +923000000111 |
  | V-TEST-01G | general | P-TEST-01 | |
  | V-TEST-02P | plumbing | Lahore, emergency-capable | +923000000121 |
  | V-TEST-02G | general | P-TEST-02 | +923000000122 |

  The vendor phone numbers are fake.
- Prep: earlier open test tickets for U-TEST-01/02 were set to CLOSED, and the V-TEST-* `active_jobs` were reset to 0.

**FAQ ingestion:** `sample_pet_policy.txt` → 2 vectors in index `elarion-faq`, namespace **`policy-docs-dev`**. The main namespace was not touched. Google key OK (`gemini-embedding-001`, 768 dims); Pinecone key OK.

---

## Level 2 results

| Row | Channel | Expected | Result |
|---|---|---|---|
| **WA-1** leak | WhatsApp | Recognised; unclear answer re-asked (M2); ticket with `source_channel` whatsapp; CONTRACTED vendor; paused | **PASS** |
| **A1** | Approvals API | Paused WA-1 run listed | **PASS** |
| **A2** approve | Approvals API | ASSIGNED; vendor + tenant messaged | **PASS** |
| **WA-dup** | WhatsApp | Existing ticket number + status, no new ticket | **PASS** (minor: asked permission/pets first) |
| **WA-update** | WhatsApp | Status from `get_ticket_status` | **PASS** |
| **WA-2** gas | WhatsApp | Emergency ticket + escalation + **real Slack**; no "stay on the line" | **PASS** |
| **WA-faq** cat | WhatsApp | Answer from the dev namespace | **PASS** on the third run: 1st run hand-off (harness blocked Pinecone), 2nd run found **N4** |
| **VAPI-1** leak | VAPI | Caller recognised; ticket `source_channel` vapi; LOCATION_BASED vendor; paused | **PASS** |
| **REJECT** | Approvals API | Tenant told on WhatsApp | **PASS** |
| **VAPI-2** gas | VAPI | Emergency ticket + escalation + alert (intercepted); voice wording | **PASS** |
| **API-1-id** light | Pipeline API | Identified; electrical ticket; general-pool vendor; paused | **PASS** |
| **API-N3** "Thanks!" while paused | Pipeline API | Approval kept | **FAIL → fixed (N3) → PASS** |
| **API-N3-status** "Any update?" while paused | Pipeline API | Answered; approval kept | **PASS** |
| **API-approve** + PATCH | Approvals + Maintenance API | ASSIGNED; vendor + tenant messaged; status change messaged | **PASS** |
| **D** | Dashboard API | New rows listed on every page | **PASS** |

### WA-1: leak on WhatsApp (T-TEST-01)
| Tenant | Agent |
|---|---|
| Water is leaking under my kitchen sink | Do we have your permission to enter the unit to fix this if you're not home? (Yes / No) |
| Unit T1-101 | Sorry, I need a clear answer to that one. May our technician enter your unit to do the repair if you're not home? Please reply Yes or No. |
| Yes, you can go in if I'm not home. | Are there any pets in the unit we should know about? (Yes / No) |
| Yes, one cat. | I have submitted your request for review. I will notify you as soon as it's approved. |

- **Ticket:** TKT-892f20e6: T-TEST-01 / U-TEST-01 / plumbing / medium / OPEN / permission yes / pets yes / `source_channel` **whatsapp**.
- **Vendor matching:** `assignment_attempts` CONTRACTED → MATCHED V-TEST-01P ("plumbing vendor serving P-TEST-01").
- **Approval:** the thread paused with 1 interrupt.

### A1 + A2: approve
- **A1:** `GET /api/v1/approvals` listed thread `whatsapp:923710151072` (ticket TKT-892f20e6, proposed V-TEST-01P, channel whatsapp).
- **A2:** `POST …/maintenance/decision` approve → HTTP 200.
  - Response: `tenant_notified: true`, `tenant_notification_status: SENT`, `still_paused: false`.
  - Ticket after: V-TEST-01P, **ASSIGNED**.
  - Audit rows: ASSIGN_VENDOR, MAINTENANCE_APPROVAL_DECISION, VENDOR_NOTIFIED (SENT via whatsapp), TENANT_NOTIFIED (SENT via whatsapp).
- **Vendor message** (intercepted, to +923000000111): "New job assigned to Test Plumbing One (contracted P-TEST-01): maintenance ticket #TKT-892f20e6. Issue: Plumbing: Water is leaking under my kitchen sink. Urgency: MEDIUM. Location: unit U-TEST-01, 1 Test Street, Lahore, Lahore. Tenant: Test Tenant One, +923710151072. Permission to enter… Reply ACCEPT or DECLINE."
- **Tenant message** (intercepted, to 923710151072): "Hi Test Tenant One, an update on your maintenance request #TKT-892f20e6: Test Plumbing One (contracted P-TEST-01) has been assigned and will contact you to arrange a visit."

### WA-dup: duplicate leak
| Tenant | Agent |
|---|---|
| My kitchen sink is leaking again | (permission question) |
| Yes, you can go in if I'm not home. | (pets question) |
| No pets. | You already have a request open for this: ticket #TKT-892f20e6 has been assigned to Test Plumbing One (contracted P-TEST-01). I haven't created a second ticket. If anything has changed or got worse, tell me and I'll add it for the team. |

No new ticket; audit row CREATE_TICKET_DUPLICATE. Minor: the duplicate is only detected after the permission/pets questions.

### WA-update: "Any update on my request?"
Reply: "Here's the latest: ticket #TKT-892f20e6 has been assigned to Test Plumbing One (contracted P-TEST-01) (plumbing, reported 2026-12-10)." Handled by `ticket_status`; no maintenance intake was started.

### WA-2: gas on WhatsApp (real Slack alert)
- **Reply:** "This sounds like an emergency. I've logged it as an emergency ticket, #TKT-d14a15c7, and I'm alerting our property team now. A member of the team will contact you as soon as possible. If anyone is in danger, leave the area now and call emergency services on 1122."
- **Ticket:** TKT-d14a15c7: T-TEST-01 / urgency **emergency** / permission and pets "unconfirmed" / `source_channel` whatsapp. Category "general" (LLM).
- **Escalation:** #37 EMERGENCY / CRITICAL / OPEN / notified, with the correct tenant, lease and property.
- **Slack:** sent for real at 12:32:19 UTC (see Summary).

### WA-faq: "Can I keep a cat?"
1. **First run (wa2):** the harness had not allowed Pinecone, so the FAQ handed off gracefully. That created escalation #38 FAQ_HANDOFF, whose alert was intercepted; it is a test artefact.
2. **Second run:** the FAQ answered, but **the reply was never sent**. `whatsapp_server.py` printed it first, and the Windows console (cp1252) couldn't encode the U+202F character in the LLM's text, so `print()` raised. This is **N4**: fixed in `ba4cc69f`, regression test added.
3. **Third run:** "Yes, you may keep a cat as one of the approved domestic pets, provided you obtain prior written approval from property management, pay the required pet deposit, and register the cat within the specified timeframe. (Pet Policy, Sec. 1; Sec. 2; Sec. 3)". Sent (intercepted); no escalation.

### VAPI-1 + REJECT: leak by phone (T-TEST-02)
- **VAPI-1:** the same 3 questions, then "submitted for review".
  - Ticket TKT-09723b9c: plumbing / medium / `source_channel` **vapi**.
  - Vendor matching: CONTRACTED → NO_CANDIDATE ("No plumbing vendor for P-TEST-02 / Lahore"), then LOCATION_BASED → MATCHED **V-TEST-02P** ("plumbing vendor serving Lahore"). Paused.
- **REJECT:** HTTP 200, `tenant_notification_status: SENT`.
  - Reply: "…logged as ticket #TKT-09723b9c. It's on our maintenance board for a coordinator to assign a technician…"
  - Tenant WhatsApp to 923119051194 (intercepted): "Hi Test Tenant Two, an update on your maintenance request #TKT-09723b9c: our coordinator is arranging a technician for it. We'll message you as soon as one is assigned."
  - Ticket stays unassigned (`assignment_status` UNASSIGNED), and the SLA monitor picks it up.

### VAPI-2: gas by phone
- **Reply:** "…I've logged it as an emergency ticket, #TKT-dc9494a5, and I'm alerting our property team now. A member of the team will **call you back right away**. If anyone is in danger, leave the area now and call emergency services on 1122."
- **Ticket and escalation:** TKT-dc9494a5 (emergency, `source_channel` vapi, category "security" from the LLM); escalation #48 EMERGENCY / CRITICAL.
- **Alert:** intercepted.

### API-1-id, N3 check, approve, PATCH (T-TEST-02 on the pipeline API)
- **API-1-id:** "The ceiling light in my bedroom is not working" → permission → pets → submitted.
  - Ticket TKT-cc8f01f2: electrical / `source_channel` **api**.
  - Vendor matching: CONTRACTED and LOCATION_BASED → NO_CANDIDATE, then FALLBACK_POOL → MATCHED **V-TEST-02G** (general vendor serving P-TEST-02). `awaiting_approval: true`.
- **API-N3, first run (before the fix): FAIL.** "Thanks!" started a new graph run on the paused thread:
  - The interrupt was dropped, and the approval vanished from `GET /approvals`.
  - The tenant was asked "Are there any pets in the unit?" again.
  - Ticket TKT-126259b7 was left unassigned. It was closed as test data.
- **N3 fix** (`94b2466c`): `invoke_pipeline` checks for a pending vendor approval before the turn.
  - Emergencies and "any update?" run on a one-off side thread.
  - Anything else gets a holding reply.
- **API-N3, second run: PASS.**
  - "Thanks!" → "Thanks. Your request #TKT-cc8f01f2 is with our maintenance coordinator, who is approving the technician now. I'll message you as soon as that's done. If anything becomes dangerous (gas, fire, flooding, sparks), tell me straight away and I'll alert the team." The interrupt is still pending.
  - "Any update on my request?" → "ticket #TKT-cc8f01f2 is open and waiting for a technician to be assigned (electrical, reported 2026-12-10)". It ran on a side thread; the interrupt is still pending.
- **API-approve:** the run was still in the queue. Approve → HTTP 200, ASSIGNED to V-TEST-02G.
  - Vendor job sheet to +923000000122 (intercepted).
  - Tenant message to 923119051194 (intercepted).
- **PATCH** `/api/v1/maintenance/tickets/TKT-cc8f01f2` `{status: IN_PROGRESS}` → HTTP 200.
  - `ticket_status_log` OPEN → IN_PROGRESS; audit rows TICKET_UPDATE and TENANT_NOTIFIED.
  - Transcript system message added.
  - Tenant WhatsApp (intercepted): "Hi Test Tenant Two, an update on your maintenance request #TKT-cc8f01f2: it is now in progress."

### D: dashboard check
| Endpoint | HTTP | Check |
|---|---|---|
| `/api/v1/maintenance/tickets` | 200 | All 5 new tickets listed, with vendor and assignment status |
| `/api/v1/dashboard/conversations` | 200 | 22 conversations. T-TEST-02's API conversation shows tenant, property, unit `T2-202`, channel api, workflow `ticket_status` |
| `/api/v1/dashboard/overview` | 200 | stats (22 conversations, 14 escalations); needs_attention lists escalations #48 and #38; recent activity shows the N3 holding reply |
| `/api/v1/escalations` | 200 | 14 open, newest #48 EMERGENCY with correct tenant, lease and property, notified |
| `/api/v1/approvals` | 200 | Maintenance queue empty after the decisions; 14 escalations; no errors |

Note: T-TEST-01's WhatsApp conversation stays "CRITICAL / Escalated" because it contains the gas emergency. That is expected until a person reviews it.

### SLA monitor (Step 9)
`python -m app.jobs.scheduler --run-once maintenance_monitor` on dev with sends intercepted → SUCCESS (scanned 2, healthy 2). Worker setup is in `docs/operations/scheduler.md`.

---

## Bugs

**Fixed in Step 2:** H3, H4, H9, H10, M1, M2, M3, N2, N3, N4.

**New in this run**
- **N3 (high, fixed):** a message on a thread paused for vendor approval dropped the approval.
- **N4 (high on Windows hosts, fixed):** a reply containing a character the console can't encode was never sent.

**Still open**
- **M8:** root `test_full_text_flow::test_emergency_flow_is_flagged` fails with PoolClosed in the full run; it passes alone.
- **Vendor replies:** ACCEPT/DECLINE from the vendor is not processed.
- **Minor:**
  - Duplicate detected only after the permission/pets questions.
  - The LLM gives gas leaks an inconsistent category (general/security).
  - Reject leaves `assignment_status` UNASSIGNED instead of a manual-assignment flag.
  - While an approval is pending, the "any update?" text says "waiting for a technician" instead of "awaiting approval".
  - The vendor address repeats the city ("Lahore, Lahore", test property data).
- Outside Maintenance, unchanged: H2 (rent reads SQLite), H8 (email identity), N1 (leasing loses context).

## Migrations
- **006** (maintenance SLA columns): applied to the **dev branch only**.
- **Main:** 006 will be applied with 013/014's backup procedure after Phase 2, by the user's decision. (013 and 014 are already on main since 2026-12-09.)

## Test data left on dev
- Vendors V-TEST-01P/01G/02P/02G.
- Tickets TKT-892f20e6, TKT-cc8f01f2 (assigned / in progress), TKT-d14a15c7 (open emergency), plus closed test tickets.
- Escalations #37, #38 and #48 plus earlier open test escalations (14 open in total).
- Audit rows and checkpoint threads from the runs.
- 2 vectors in Pinecone namespace `policy-docs-dev`.
