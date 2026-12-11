# Test Report: Elarion / UnitRally (2026-12-11, run 6: Phase 4, lease renewal & documents)

**Previous reports:** run 5 (Phase 3 live WhatsApp test) is in [run5_2026-12-10.md](run5_2026-12-10.md); runs 4 and 4b are in [run4_2026-12-10.md](run4_2026-12-10.md).

## Summary

- **Fixes:** Phase 4 is built: 12 fix/feature commits (P4-0 … P4-11) on `new-frontend`, each with regression tests.
- **Tests:** the full backend suite gives **548 passed, 2 skipped**. The dashboard type-checks and builds.
- **Dev scenarios:** S1–S5 all gave the right reply and the right database record. Run on the **Neon dev branch** (`.env.test`), with **every outbound send intercepted**: WhatsApp Graph API, Slack webhook and email were recorded, not sent. Only the LLM (Groq) was real.
- **Scenario run bugs:** two were found and fixed: P4-10 (escalation pointed at the wrong lease) and P4-11 (Leasing page times).
- **Open items** are listed at the end. The main one for you: **create the two WhatsApp templates in Meta** (exact text below) before the live test.

## Commits

| ID | Commit | What changed |
|---|---|---|
| P4-0 | `6fd1a0e3` | The Slack webhook URL is no longer written to the logs (HTTP client loggers at WARNING) |
| P4-1 | `03d50881` | **H4:** `run_rent_renewal` loads the tenant's active lease (lease_id, property, end date, rent) from Neon before the subgraph; per-turn state reset |
| P4-2 | `c1256d06` | "Your property manager has been notified" only when the request row was saved; otherwise an escalation and an honest reply (unknown sender, no lease, lease unreadable, not recorded, still unclear) |
| P4-3 | `b733a9af` | YES / negotiation more than 90 days before the end date → EARLY_INTEREST, tenant told when renewals open |
| P4-4 | `f2c67151` | Slack alert on every renewal intent (YES / NEGOTIATION); one open request per lease, later messages added to it |
| P4-5 | `672db75a` | WhatsApp template sending (name + parameters); free text only inside the 24-hour window; NO_TEMPLATE otherwise |
| P4-6 | `5a46191a`, `adee460e` | Renewal requests in the Approvals queue: **Approve renewal / Request more info / Decline**; tenant messaged with the outcome on their channel; audited |
| P4-7 | `74ec257f` | Reminders: one per lease, none after an answer, WhatsApp via template, conversation primed so "YES" reaches renewal |
| P4-8 | `86b9cce1` | The agent never claims it received a document: honest reply to media and to "I've sent my CNIC"; checklist reads the DB; no auto-VERIFIED |
| P4-9 | `b3a08c4f` | Live Leasing page (`GET /api/v1/leasing/overview`) |
| P4-10 | `a5d5eec0` | Escalations record and alert the lease the conversation was about (found in S4) |
| P4-11 | `4884a9bd` | Leasing page: true "x ago" times (UTC) and "lease ended" label (found in the page check) |

## Dev data used

| Tenant | Contact | Lease | Ends (days left on 2026-12-11) | Used for |
|---|---|---|---|---|
| T-TEST-01 Test Tenant One | +923710151072 (WhatsApp, allowlisted) | L-TEST-01, PKR 55,000 | 2027-01-31 (51) | S1 |
| T-100 Hamza Arshid (seed) | +923001234567 (not allowlisted) | L-003 nearest of 5 leases, PKR 95,000 | 2026-12-24 (13) | S4, S2 |
| T-101 John Doe (seed) | tenant@example.com (email) | L-002, PKR 120,000 | 2027-01-23 (43) | S3 |
| T-TEST-02 Test Tenant Two | +923245096264 | L-TEST-02 | 2027-06-30 (201) | S5 |

For the run, the harness set `WHATSAPP_TEMPLATE_RENEWAL_REMINDER=lease_renewal_reminder` and `WHATSAPP_TEMPLATE_RENEWAL_UPDATE=lease_renewal_update`, as if both templates were approved.

## Scenarios

### S1: expiring lease → reminder → YES → manager approves → tenant told: **PASS**

| Step | Result |
|---|---|
| `lease_expiry_scan` (run-once) | 8 leases scanned, **18 events** created, 0 errors |
| `renewal_reminder_scan` (run-once) | 18 events → **one reminder per lease** (6), 12 SUPERSEDED. Details below. |
| T-TEST-01: "YES" | Reply: *"Thanks, Test. I've recorded that you'd like to renew your lease for 1 Test Street, Lahore (it ends on 31 January 2027), and your property manager has been notified. They'll review it and get back to you here with the renewal terms."*<br>DB: `renewal_intents` #1 YES / PENDING_MANAGER_REVIEW; `manager_notifications` #7 RENEWAL_INTENT_YES / PENDING, alert DISPATCHED.<br>Slack (intercepted): *"Renewal request #7: Test Tenant One (T-TEST-01) wants to renew · Lease L-TEST-01, 1 Test Street, Lahore, ends 2027-01-31, rent PKR 55,000/month · Tenant said on whatsapp: "YES" · Open the Approvals page…"* |
| Manager approves (`POST /api/v1/approvals/renewals/7/decision`, note "Same rent for 12 months.") | HTTP 200, #7 → **APPROVED**, audit `RENEWAL_DECISION`.<br>Tenant message sent as WhatsApp free text (inside 24 h), intercepted: *"Hi Test, an update on your lease renewal for 1 Test Street, Lahore: Your property manager has approved the renewal of your lease (the current lease ends on 31 January 2027). We'll send you the new lease agreement to sign. Please have these documents ready: Signed Renewal Lease Agreement, Government CNIC / National ID Copy. We'll tell you how to send them; documents can't be received in this chat yet. Note from your property manager: Same rent for 12 months. If you have any questions, just reply here."* |

Reminder dispatch details:

| Lease | Window | Channel | Result |
|---|---|---|---|
| L-TEST-01 | 60-day | WhatsApp | **SENT** as free text (the tenant wrote within 24 h); conversation **PRIMED** |
| L-001 | 90-day | WhatsApp | template `lease_renewal_reminder` built → BLOCKED (not on OUTBOUND_ALLOWLIST) |
| L-003 | 30-day | WhatsApp | template `lease_renewal_reminder` → BLOCKED (allowlist) |
| L-005 | lease ended | WhatsApp | template `lease_renewal_update` → BLOCKED (allowlist) |
| L-002, L-004 | 60-day, lease ended | email | BLOCKED (allowlist) |

A second `renewal_reminder_scan` found 0 pending events and sent nothing.

### S2: NO: **PASS**
T-100: *"No, I won't renew my lease, I'm moving out at the end"*
- Reply: *"Thank you for letting us know. I've recorded that you don't plan to renew your lease for 123 Main St Building, which ends on 24 December 2026. Your property team can see this in their records. If you change your mind before then, just message us here."*
- DB: `renewal_intents` #4 NO / TENANT_DECLINED on **L-003**, the nearest of T-100's five leases. No manager request; it shows on the Leasing page.

### S3: NEGOTIATION ("can you lower the rent?"), by email: **PASS**
| Step | Result |
|---|---|
| T-101: "I'd like to renew my lease, but can you lower the rent?" | Reply: *"Thanks, John. I've recorded that you'd like to discuss the renewal terms for 123 Main St Building, and your property manager has been notified. They'll review your request and reply to you here. Your current lease and rent stay as they are until then (the lease ends on 23 January 2027)."*<br>DB: intent #5 NEGOTIATION; request #8 RENEWAL_NEGOTIATION / PENDING. Slack alert: *"…wants to discuss the renewal terms…"* |
| Manager: **Request more info**, "What rent and term are you proposing?" | #8 → INFO_REQUESTED. Tenant email built ("…needs a little more information before deciding: What rent and term are you proposing? Please reply…") → BLOCKED by the test allowlist, shown on the card as "Not sent" |
| T-101: "I could do 50000 a month for 12 months." | Reply: *"Thanks, John. I've added this to your open renewal request…"*<br>DB: intent #6; request #8 now holds 2 messages.<br>Slack: *"Update on renewal request #8 … Asked for: proposed rent PKR 50,000, 12-month term"* |
| Manager: **Decline**, "We can't lower the rent this year." | #8 → DECLINED, audited. Tenant email built ("…has decided not to renew your lease, which ends on 23 January 2027. Their note: …") → BLOCKED (allowlist) |

### S4: UNCLEAR: **PASS** (after P4-10)
T-100: *"Not sure if I want to renew my lease"*
- Reply: *"Thanks for your message, Hamza. Your lease for 123 Main St Building ends on 24 December 2026. Would you like to renew it? Reply YES to renew, NO if you plan to move out, or tell me what you'd like to change…"*
- DB: intent #2 UNCLEAR / CLARIFICATION_REQUIRED.

T-100: *"hmm maybe, let me think"*
- Reply: *"Sorry, I still couldn't tell whether you'd like to renew. I've asked a member of our property team to contact you to talk it through."*
- DB: escalation RENEWAL_HANDOFF, plus a Slack alert.
- **Bug found:** escalation #113 was linked to **L-007** (T-100's latest lease, ending 2028), not L-003. Fixed in **P4-10**. Re-run: escalation #122 and its alert name **L-003**.

### S5: "I want to renew" from a tenant with no expiring lease: **PASS** (logic), with a finding
- **Fresh conversation:** reply *"Thanks, Test. Your current lease for 2 Test Street, Lahore runs until 30 June 2027, so it isn't due for renewal yet. Renewals open 90 days before the end date, on 1 April 2027, and we'll message you then. I've noted that you'd like to renew."* DB: intent #7 YES / **EARLY_INTEREST**; no manager request, no alert.
- **T-TEST-02's real WhatsApp thread:** reply *"Are there any pets in the unit? Please reply Yes or No."* The thread still holds the unfinished maintenance request from the Phase 3 live test (L6), so the renewal message was taken as an answer to it. This is the **open Phase 3 finding** "new message absorbed into an unfinished request"; renewal is affected too. Not fixed here: it needs a design decision (below).

### Extra checks
- **Document claim:** T-TEST-01, *"I've sent my CNIC"*, got *"Thanks for letting me know. I can't receive documents in this chat yet, so nothing has been received on our side. Please keep them ready: your property team will tell you how to send them."* The workflow did not run.
- **Leasing page** (headless browser, live dev data, all writes blocked): every check passed.
  - 6 expiring leases, matching the API.
  - L-TEST-01 shows Approved; L-002 shows Declined.
  - Reminder, answer and decision lists match the API.
  - No demo label, no page errors.
- **Approvals page:** the "Renewal requests" section renders (0 pending, since both requests were decided).

## WhatsApp templates to create in Meta

Create both in WhatsApp Manager → Message templates:
- **Category:** Utility.
- **Language:** English (`en`).
- **Body:** exactly as below. Variables are numbered in order.
- No header, footer or buttons needed.

After approval, set in `langgraph_agent/.env` (and `.env.test` for the live test):
```
WHATSAPP_TEMPLATE_RENEWAL_REMINDER=lease_renewal_reminder
WHATSAPP_TEMPLATE_RENEWAL_UPDATE=lease_renewal_update
WHATSAPP_TEMPLATE_LANGUAGE=en
```

**1. `lease_renewal_reminder`**: the proactive reminder when the tenant hasn't written in the last 24 h.
```
Hi {{1}}, your lease for {{2}} ends on {{3}}, which is {{4}} days from now. Would you like to renew it? Reply YES to renew, NO if you plan to move out, or tell us what you would like to discuss.
```
Sample values for Meta's review: {{1}} `Ali`, {{2}} `1 Test Street, Lahore`, {{3}} `31 January 2027`, {{4}} `51`.

**2. `lease_renewal_update`**: the manager's decision (and an ended-lease reminder) outside the 24 h window.
```
Hi {{1}}, there is an update on your lease renewal for {{2}}: {{3}} Reply to this message if you have any questions.
```
Sample values: {{1}} `Ali`, {{2}} `1 Test Street, Lahore`, {{3}} `Your property manager has approved the renewal of your lease.`

Until both are approved, a reminder or decision for a tenant who hasn't written in 24 h is recorded as **NO_TEMPLATE** and **not sent**. The Leasing page and the Approvals card show "Not sent".

## Test data written on the dev branch
- `lease_expiry_events` 18
- `renewal_reminders` 6
- `renewal_intents` #1–#7, plus 2 UNCLEAR rows from the S4 re-run
- `manager_notifications` #7 (APPROVED) and #8 (DECLINED)
- `human_escalations` #110–#113 and #122
  - #110–#112 are unknown-sender handoffs from a first harness pass in which the tenant-lookup client wasn't connected. The agent's honest fallback worked, but these aren't real cases.
  - All are still OPEN on the Approvals page: resolve or dismiss them, or tell me to.
- Extra checkpoint threads: `whatsapp:923245096264:p4-fresh` and `whatsapp:923001234567:p4-recheck`.

## Open items: decisions and follow-up (2026-12-11, after run 6)

Your decisions on the run 6 open items, done on the dev branch:

| ID | Commit | What changed |
|---|---|---|
| P4-12 | `e8f67529` | **Stale-workflow capture, option (c).** While a maintenance request or renewal conversation is open, every message is classified first, in that context:<ul><li>an emergency always wins;</li><li>asking for a person, "any update?", an FAQ question, a renewal or rent message, or (via a context-aware LLM check) any clearly different topic leaves the open workflow, and the new topic starts clean;</li><li>short answers ("no", "Unit 4B") and continuations resume it; so does an LLM failure.</li></ul>Unfinished **maintenance drafts expire after 24 h**: a message that would continue one gets "Reply CONTINUE to carry on with it, or NEW to start a new request", and CONTINUE repeats the last question. Renewal conversations do not expire, so a reminder can still be answered days later. When a maintenance draft is set aside for a non-emergency topic, the reply says so. 27 regression tests, including S5 and a mid-maintenance "I smell gas" on the real pipeline graph |
| P4-13 | `589681da` | **Timestamps app-wide.** A psycopg loader, installed on `import app` in every process, loads all `timestamp without time zone` columns as UTC-aware datetimes, so every endpoint sends `+00:00` / `Z`. Generated timestamps (API errors, alerts, job runs, audit, dead letters) use aware UTC too. Verified on dev through the real Approvals API |
| — | (data) | Test escalations **#110, #111, #112, #113 and #122 dismissed** (CLOSED) on dev through the Approvals API, each with an audit row and the note "Phase 4 test escalation (dev scenario run), dismissed at the user's request" |

Full suite after these: **580 passed, 2 skipped**.

### S5 rerun on T-TEST-02's real WhatsApp thread: **PASS**
- **Before:** the thread still held the unfinished Phase 3 maintenance draft (plumbing, last question *"Are there any pets in the unit? Please reply Yes or No."*, last touched 9 h earlier, so not expired).
- **T-TEST-02:** *"I want to renew my lease"*
  - Log: `topic check: leaving maintenance for rent_renewal (renewal keywords)`.
  - Reply: *"Thanks, Test. Your current lease for 2 Test Street, Lahore runs until 30 June 2027, so it isn't due for renewal yet. Renewals open 90 days before the end date, on 1 April 2027, and we'll message you then. I've noted that you'd like to renew.*<br>*(Your earlier maintenance request wasn't finished, so I've closed it. If you still need it, just tell me about it again.)"*
  - DB: `renewal_intents` #10 YES / EARLY_INTEREST on L-TEST-02. No manager request, no escalation, no sends. The thread no longer holds the draft (`active_department` cleared).

### Meta templates
You submitted `lease_renewal_reminder` and `lease_renewal_update`; both are **in review**. Once approved, set the env vars listed above.

## Open items
1. **Meta templates:** in review; then set the env vars and run the short live WhatsApp test.
2. ~~Stale-workflow capture~~: fixed in P4-12.
3. **Scheduler in production:** Phase 10 (your decision).
4. ~~Timestamps without a timezone~~: fixed app-wide in P4-13.
5. **Document upload:** Phase 8.
