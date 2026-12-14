# Test Report: Elarion / UnitRally (2026-12-11, run 8: Phase 5, rent reminders & arrears; decisions applied 2026-12-12)

**Previous reports:** run 6 (Phase 4, lease renewal & documents) and run 7 (its open items and the S5 rerun) are in [run6_2026-12-11.md](run6_2026-12-11.md). Run 5 is in [run5_2026-12-10.md](run5_2026-12-10.md).

## Summary

- **Built:** Phase 5 is complete on `new-frontend`: 9 feature commits (P5-1 … P5-9) and 3 fixes found in the scenario run (P5-10 … P5-12). Each has regression tests.
- **H2 fixed:**
  - Rent lives in Neon: migration 016 adds `companies`, `rent_charges`, `rent_payments` and `rent_reminders`.
  - Every rent read and write uses it.
  - `database/rent_models.py` (SQLite `elarion.db`) and the old rent subgraph are deleted.
  - A guard test fails if SQLite comes back into the rent path.
- **Tests:**
  - Backend suite: **654 passed, 2 skipped**.
  - Dashboard: type-checks and builds.
  - Rent page check: 18 of 18 passed against a mocked API (no backend, no Neon writes).
- **Dev scenarios:** all 8 requested scenarios **PASS**.
  - **Where:** the **Neon dev branch** (`.env.test`).
  - **Sends:** every outbound send was **intercepted**: WhatsApp Graph API, Slack webhook and email were recorded, not sent. Only the LLM (Groq) was real.
- **Your decisions (2026-12-12), done:** migration 016 applied to **main**, a second company **C-DEMO-US** created with P-100 moved to it, and a payment methods editor per company on the Rent page (P5-13). See [Phase 5 decisions](#phase-5-decisions-2026-12-12) below.
- **Rent templates:** submitted by you in Meta; in review.

## Commits

| ID | Commit | What changed |
|---|---|---|
| P5-1 (H2) | `09836cfa` | Migration **016**:<ul><li>`companies`: currency, timezone, reminder rules, payment methods. Default row `C-DEFAULT`: PKR, Asia/Karachi.</li><li>`properties.company_id` and `properties.currency`.</li><li>`rent_charges`: one per lease per due date. Amount, currency, amount paid, status, hold flag + reason, pre-due / due / follow-up / escalation stamps.</li><li>`rent_payments`: tenant claims and staff payments, CLAIMED / CONFIRMED / REJECTED.</li><li>`rent_reminders`: every reminder, sent or not.</li></ul>Applied to **dev only** |
| P5-2 | `e930bbc4` | Ledger repository:<ul><li>Monthly charges are created from each active lease. The due day is the lease start day unless the company sets one.</li><li>Charges start from the ledger start date: the company's creation date, so no invented back-arrears.</li><li>Tenant account view.</li><li>`format_money` / currency per company, with a property override.</li></ul> |
| P5-3 | `8e8398dd` | **Reminder rules per company** (default in brackets):<ul><li>before the due date (3 days);</li><li>on the due date;</li><li>follow-ups while overdue (every 2 days, at most 3);</li><li>escalation after N overdue days (5);</li><li>grace period (0 days).</li></ul>Nothing is sent while a charge or tenant is on hold or an "I paid" claim waits. A missed due notice is sent before escalating. Daily scan `rent_reminder_scan` (also `POST /api/v1/workflows/rent-reminder/run`). It is idempotent, and the charge is stamped only when a reminder really went out |
| P5-4 | `0962a064` | Rent escalations (`RENT_OVERDUE`):<ul><li>a `human_escalations` row for the real tenant, lease and property, one per charge;</li><li>a Slack alert with the amount in its currency;</li><li>Approvals shows readable reasons ("Rent overdue"), the tenant and lease, and a link to the Rent page.</li></ul> |
| P5-5 | `51481d60` | **Tenant conversation:**<ul><li>"How much do I owe?" gets the real balance, due date, days overdue (or the next rent) and the payment methods.</li><li>"I paid…" records a **claim** (amount, method, reference, date), alerts the team and replies that staff will confirm. **The agent never calls a payment confirmed.**</li><li>"I'll pay Friday" is noted on the charge.</li><li>No lease, or the ledger can't be read: an honest hand-off (`RENT_HANDOFF`).</li><li>The `billing` intent and balance/payment phrases now route to rent, not the FAQ.</li></ul> |
| P5-6 | `af4278a2` | **Staff actions:**<ul><li>confirm a claim (amount editable; applied oldest charge first) or reject it (reason required), once only;</li><li>mark a charge paid (an open claim is confirmed instead of being counted twice);</li><li>hold / resume a charge;</li><li>`GET/PUT /api/v1/rent/settings` per company (admin).</li></ul>The tenant is told the outcome on their channel. A fully paid charge closes its open rent escalation. All actions are audited |
| P5-7 (H2) | `a6ae474c` | SQLite rent store and old rent subgraph deleted. Tenants API reads rent from the ledger (`?overdue_only`, balance, currency, last reminder, last payment). The WhatsApp server's in-process daily run uses the Neon scan and is **off unless `RENT_SCHEDULER_ENABLED=1`** (production scheduling is Phase 10). CLI `rent-reminder` check rewritten |
| P5-8 | `e3883b89` | **No hard-coded PKR** in app code (a guard test checks this):<ul><li>Renewal reminder texts, the renewal alert, the renewal and leasing APIs, and the lease context use the lease's currency.</li><li>The Overview "Outstanding rent" KPI comes from the ledger, per currency.</li><li>The dashboard's `pkr()` is replaced by `money(n, currency)`.</li></ul> |
| P5-9 | `175d3fc4` | **Live Rent reminders page** (`GET /api/v1/rent/overview`):<ul><li>tiles;</li><li>payments to confirm;</li><li>who owes what, with reminders so far, status and the scan's next step;</li><li>reminder rules editor;</li><li>reminders sent, open rent escalations, payment decisions.</li></ul>`/rent` is a connected route (no demo label). There is no send button: reminders go out only with the daily scan |
| P5-10 | `8de59170` | **Found in the run:** follow-up spacing compared a UTC stamp's date with the company's local date. A company ahead of UTC (e.g. Auckland) could get a follow-up a day early |
| P5-11 | `5f82f515` | **Found in the run:** rejecting "payment done" (no amount) said *"the payment of your payment you told us about"*. Fixed wording |
| P5-13 | `5f299a3f` | **Payment methods editor per company** (your decision). Each company has its own card on the Rent page, with reminder rules and payment methods (add, edit, remove, save).<ul><li>Saving is admin-only and checked on the server: blank and duplicate names and more than 10 methods are refused, and names are trimmed.</li><li>`RENT_SETTINGS_CHANGED` records before and after values and which settings changed.</li><li>Non-admins see rules and methods read-only (`can_edit_settings` in the overview).</li></ul>Tests: `test_rent_payment_methods.py` (dev); the Rent page check now has 28 mocked checks |
| P5-14 | `cae85d49` | `database/scripts/phase5_demo_us_company.py`: an idempotent, audited data step that creates C-DEMO-US and moves P-100. It is a dry run unless `--apply` is given, and it stops if P-100 has unpaid charges in another currency |
| P5-12 | `e45240ed` | **Found in the run:** the Rent page showed "Rejected —" for a claim without an amount. Adds `UnitRally_Dashboard_Source/e2e/rent-page.check.cjs` (18 mocked checks) |

## How rent works now

1. **Every day:**
   - The scan creates each active lease's charge for the month. Within the reminder window, it also creates next month's.
   - For every unpaid charge, it decides: pre-due reminder, due reminder, follow-up, escalation or nothing (rules above, per company).
2. **Reminders** go to the tenant's own channel:
   - **WhatsApp:** free text inside the 24-hour window, otherwise the approved template. With no template configured, nothing is sent and the reminder is logged as `NO_TEMPLATE`.
   - Email otherwise.
   - Every attempt is logged in `rent_reminders`, with the reason when not sent.
3. **Escalation:** after N overdue days, a `RENT_OVERDUE` escalation goes into the Approvals queue with a Slack alert. No more automatic messages are sent after that.
4. **Tenant says "I paid":** a CLAIMED payment is recorded, the team gets an alert, and reminders pause. The balance does not change until staff confirm.
5. **Staff decide on the Rent page:**
   - **Confirm:** the payment is applied and the tenant is told. A fully paid charge closes its escalation.
   - **Reject:** a reason is required, the tenant is told, and reminders resume.
   - Staff can also mark a charge paid, or hold/resume it.

## Dev data used

| Lease | Tenant | Contact | Rent | Used for |
|---|---|---|---|---|
| L-TEST-02 | T-TEST-02 Test Tenant Two | +923245096264 (allow-listed) | PKR 42,000, due on the 1st | Reminder timeline R1–R4. Treated as **outside the 24-hour window** (silent for weeks), so the rent **templates** were used |
| L-TEST-01 | T-TEST-01 Test Tenant One | +923710151072 (allow-listed) | PKR 55,000, due on the 1st | Conversation C1–C3 on its **real WhatsApp thread** (inside the window, so replies are free text). Opening arrears: rent due 1 Dec 2026, added as an opening-balance charge because the ledger starts on 11 Dec 2026 |
| L-002 | T-101 John Doe | tenant@example.com (not allow-listed) | PKR 120,000 | Hold scenario. Opening-balance charge due 8 Dec 2026 |

**Payment methods:** for the run only, the company had two test methods ("Bank transfer: TEST BANK 0000-1111 (dev)", "JazzCash: 0300 0000000 (dev)"). They were set and restored to none through `PUT /api/v1/rent/settings`.

**Simulated dates (timeline only):** the scan ran with `today` set to 29 Dec … 8 Jan. After each scan, the harness set that scan's stamps to 08:00 Karachi on the simulated day, which is what a real daily run would record. The conversation and hold scenarios used the real date (11 Dec 2026).

## Scenarios

The first pass (run 8a) found P5-10, P5-11 and P5-12, plus two harness mistakes. After the fixes, the rent tables on dev were cleared (they had been empty before the run) and everything was run again. **Results below are from that clean run (8b): 11 Dec 2026, 20:37–20:41 UTC.**

### R1: upcoming due date → reminder: **PASS**
- **Scan 29 Dec 2026** (3 days before 1 Jan): charge #212 created (PKR 42,000, due 1 Jan 2027). Decision `PRE_DUE` "due in 3 days".
  - Sent as template **`rent_due_reminder`** (en): `["Test", "PKR 42,000", "2 Test Street, Lahore", "1 January 2027"]`.
  - `rent_reminders`: SENT, mode template.
- **Same day again:** nothing (`not due yet`). The scan is idempotent.

### R2: due date: **PASS**
- **Scan 1 Jan 2027:** `DUE` "due today".
  - Template `rent_due_reminder`, same parameters.
  - `due_reminder_at` stamped.

### R3: overdue follow-ups: **PASS**
- **2 Jan:** nothing. "next follow-up 1 day(s) from now": follow-ups come every 2 days after the due notice.
- **3 Jan:** `FOLLOWUP`, template **`rent_overdue_reminder`**: `["Test", "PKR 42,000", "2 Test Street, Lahore", "1 January 2027", "2"]`.
- **5 Jan:** `FOLLOWUP`, same template with `"4"`. `followup_count` 2.

### R4: escalation after N days: **PASS**
- **Scan 6 Jan** (5 days overdue): `ESCALATE` "5 days overdue (escalate after 5)". No message to the tenant.
- **Escalation #190:** `RENT_OVERDUE`, OPEN, T-TEST-02 / **L-TEST-02** / P-TEST-02. It is in `GET /api/v1/approvals`.
- **Slack alert** (intercepted):
  > Escalation #190: Rent Overdue
  > From: Test Tenant Two (T-TEST-02) via whatsapp
  > Property: P-TEST-02, lease L-TEST-02
  > Test Tenant Two: Rent of PKR 42,000 for 2 Test Street, Lahore was due on 1 January 2027 and is 5 days overdue (lease L-TEST-02). Reminders sent: pre-due, due date, 2 follow-up(s). No payment claim.
  > Open the Approvals page to act on it.
- **Scan 8 Jan:** nothing ("escalated: with staff").
- **Close-out:** staff then marked the charge paid. The tenant got template **`rent_payment_update`**: `["Test", "2 Test Street, Lahore", "we have confirmed your payment of PKR 42,000. You have no rent outstanding."]`. **Escalation #190 → RESOLVED** automatically.

### C1: tenant asks "how much do I owe?": **PASS**
T-TEST-01, real pipeline (keyword → rent department):
> Hi Test, your rent balance for 1 Test Street, Lahore is PKR 55,000. Your rent of PKR 55,000 was due on 1 December 2026 (11 days ago). You can pay by: Bank transfer (TEST BANK 0000-1111 (dev)); JazzCash (0300 0000000 (dev)). If you have already paid, reply "I paid" with the amount and reference so our team can confirm it.

### C3: staff reject a claim: **PASS**
- **T-TEST-01:** *"payment done"*
  > Thanks, Test. I've recorded that you paid your rent. Our team will check it and confirm. Until they do, your balance still shows PKR 55,000. I'll message you here once it's confirmed.
  - `rent_payments` #54: CLAIMED, no amount.
  - Slack: *"Payment claim #54: Test Tenant One (T-TEST-01) says they paid an unstated amount … Not confirmed yet: open the Rent page to confirm or reject it."*
- **Scan the same day:** nothing for the charge ("payment claim waiting for staff").
- **Reject without a reason:** refused, **422** "Write a short reason for the tenant."
- **Reject with a reason:** 200. #54 REJECTED, nothing applied, balance PKR 55,000. Audit `RENT_PAYMENT_DECISION`.
  - Tenant told (WhatsApp, inside the window, free text):
  > Hi Test, we could not confirm the payment you told us about, so your balance is still PKR 55,000. Note from our team: We have no transfer for December yet. Please send the reference or receipt.

### C2: tenant says "I paid" → staff confirm → tenant told: **PASS**
- **T-TEST-01:** *"I paid 55,000 yesterday by bank transfer, ref TX-TEST-501"*
  > Thanks, Test. I've recorded that you paid PKR 55,000 by bank transfer (reference TX-TEST-501). Our team will check it and confirm. Until they do, your balance still shows PKR 55,000. I'll message you here once it's confirmed.
  - #55 CLAIMED: 55,000, bank transfer, TX-TEST-501, paid on 10 Dec.
  - Slack alert with amount and reference.
- **T-TEST-01:** *"so is my payment confirmed?"* The agent does **not** say yes:
  > Hi Test, your rent balance for 1 Test Street, Lahore is PKR 55,000. … We have your message that you paid PKR 55,000 (11 December 2026); our team is checking it and will confirm. Until then it isn't counted in your balance. …
- **Staff confirm #55:** 200. Charge #220 → PAID. Audit row.
  - Tenant told:
  > Hi Test, we have confirmed your payment of PKR 55,000. You have no rent outstanding. Thank you!
- **T-TEST-01:** *"how much do I owe now?"*
  > Hi Test, you have no rent outstanding for 1 Test Street, Lahore. Your next rent of PKR 55,000 is due on 1 January 2027.
- **Confirming #55 again:** refused, **409** "Payment #55 was already confirmed."

### H: tenant on hold gets no reminders: **PASS**
- Charge #221 (PKR 120,000, due 8 Dec, 3 days overdue).
- **Staff put T-101 on hold** (`POST /api/v1/tenants/T-101/hold`, audited). Scan: nothing ("tenant on hold").
- **Charge hold instead:** tenant hold released (tenants API) and the charge held through the Rent API (reason "payment plan agreed (scenario)", audited). Scan: nothing ("charge on hold").
- **Resume:** the next scan sends the missed due notice (`DUE` "due 4 days ago, no due notice yet").
  - It was **BLOCKED** by the outbound allowlist, because tenant@example.com is not allow-listed. It is logged in `rent_reminders` with that reason.
- **Staff mark it paid** (cash, note): PAID. The tenant notice was also BLOCKED by the allowlist (recorded honestly).

### Rent page
- **Live on dev data** (read-only; all writes blocked): the page matches the API (5 reminders, 4 decisions, no demo label, no errors). Screenshot: [assets/run8_rent_page_dev.png](assets/run8_rent_page_dev.png).
  - The timeline reminders show "just now" because their stamps are the simulated 2027 dates.
- **Mocked API, 18 checks:** [assets/run8_rent_page_mocked.png](assets/run8_rent_page_mocked.png). Checked:
  - PKR, £ and $ on the right rows, never a stray PKR;
  - overdue / hold / claim / escalation badges;
  - confirm sends the amount;
  - reject and hold need a reason;
  - mark paid with a partial amount;
  - resume;
  - the rules save;
  - mobile layout.

## WhatsApp templates to create in Meta

Category **Utility**, language **English**. The names below are suggestions; if you choose others, put your names in the env vars.

| Template / env var | Body | Variables (sample) |
|---|---|---|
| `rent_due_reminder`<br>`WHATSAPP_TEMPLATE_RENT_DUE` | Hi {{1}}, a reminder that your rent of {{2}} for {{3}} is due on {{4}}. Reply to this message if you have any questions or if you have already paid. | {{1}} first name (Ayesha) · {{2}} amount with currency (PKR 55,000) · {{3}} property (Flat 4B, Gulberg Heights) · {{4}} due date (1 January 2027) |
| `rent_overdue_reminder`<br>`WHATSAPP_TEMPLATE_RENT_OVERDUE` | Hi {{1}}, your rent of {{2}} for {{3}} was due on {{4}} and is now {{5}} days overdue. Please pay as soon as possible, or reply to this message if you have already paid. | {{1}} Ayesha · {{2}} PKR 55,000 · {{3}} Flat 4B, Gulberg Heights · {{4}} 1 January 2027 · {{5}} 3 |
| `rent_payment_update`<br>`WHATSAPP_TEMPLATE_RENT_UPDATE` | Hi {{1}}, there is an update on your rent payment for {{2}}: {{3}} Reply to this message if you have any questions. | {{1}} Ayesha · {{2}} Flat 4B, Gulberg Heights · {{3}} we have confirmed your payment of PKR 55,000. You have no rent outstanding. |

- The pre-due and due-date reminders share `rent_due_reminder`; follow-ups use `rent_overdue_reminder`. Staff outcomes (confirmed / not confirmed / marked paid) use `rent_payment_update`.
- Until a template is approved and its env var is set, a WhatsApp reminder to a tenant outside the 24-hour window is **not sent**. It is logged as `NO_TEMPLATE` and shown on the Rent page as "Not sent (no WhatsApp template)". Email tenants are not affected.

## Phase 5 decisions (2026-12-12)

### Migration 016 on main: **applied**
- **Precondition:** you confirmed that the Neon backup branch **`backup-before-016`** exists, created from main (you checked the Branches page; no API key was added).
- **Applied:** only `016_rent_ledger.sql`, in one transaction, on main (the host was checked to differ from dev).
  - Properties / leases / tenants: 2 / 7 / 2 before and after.
  - New tables `companies` (1 row, C-DEFAULT), plus `rent_charges`, `rent_payments` and `rent_reminders` (empty).
  - Both properties got `company_id = C-DEFAULT`. Nothing deleted.
- **No charges exist on main yet.** The first rent scan creates them, and the scan runs only when triggered until Phase 10. Charges start from the ledger start date (today), so no back-arrears are invented.

### Second company and P-100: **done on dev, then main**
Ran `phase5_demo_us_company.py`, first as a dry run and then with `--apply`. Result on **main**:

| Company | Name | Currency | Time zone | Rules | Payment methods |
|---|---|---|---|---|---|
| C-DEFAULT | Default company | PKR | Asia/Karachi | defaults (3 days before, due date, every 2 days ×3, escalate after 5) | none |
| C-DEMO-US | Demo company (US) | USD | America/Chicago | defaults | Online portal (sample): "Sample only, not a real portal"; Bank transfer (sample): "Sample only, not a real account" |

| Property | Title | City / country | Company | Amounts shown in | Active leases |
|---|---|---|---|---|---|
| P-054DDC0C | hamza | peshawar / PK | C-DEFAULT | PKR (Asia/Karachi) | 0 |
| P-100 | Demo Property (US) | Austin / US | **C-DEMO-US** | **USD** (America/Chicago) | 6 |

- **Checked through the app's own code on main:** P-100 formats as **$75,000** and Peshawar as **PKR 75,000**. The settings API returns both companies (C-DEMO-US with 2 methods, C-DEFAULT with none).
- **Audit rows on main** (actor `admin:phase5-setup`): `RENT_SETTINGS_CHANGED` "Company C-DEMO-US created…" and `PROPERTY_COMPANY_CHANGED` "P-100 moved to C-DEMO-US".
- **Note:** P-100's lease amounts are used as they are, so its 6 demo leases will be billed in USD at the same figures (e.g. $75,000 a month).
- **Dev** has the same setup. Its one old PKR charge on P-100 (#221, scenario data, PAID) keeps its PKR history.

### Payment methods editor: **built (P5-13)**
- Admins edit each company's methods on its own card. Every save is audited with before and after values; non-admins see them read-only.
- C-DEFAULT is left empty, so tenants are told the team will share payment details.
- **Checks:** 28 of 28 mocked page checks pass. They cover:
  - one card per company;
  - blank and duplicate names blocked;
  - each save goes only to its own company;
  - remove a method;
  - the non-admin view has no editors and disabled inputs.
- **Dev API tests:** an admin save is audited, bad input gives 422, and a non-admin gets 403.
- **Full suite:** **657 passed, 2 skipped**.

## Test data written on the dev branch
- **`rent_charges`** #212 (L-TEST-02, 1 Jan 2027), #220 (L-TEST-01, 1 Dec 2026, opening balance) and #221 (L-002, 8 Dec 2026, opening balance). All PAID.
- **`rent_payments`:** #54 REJECTED, #55 CONFIRMED (tenant claims); #56 and #57 CONFIRMED (staff).
- **`rent_reminders`:** 5 rows. The 4 timeline reminders carry the simulated 2027 dates.
- **Escalations:** #180, #189 and #190 (`RENT_OVERDUE`, L-TEST-02). #180 and #189 are from the first pass; all three are RESOLVED by the "marked paid" step.
- **Conversations:** T-TEST-01's real WhatsApp thread has the 5 scenario messages and replies, plus transcript lines for the staff decisions.
- **Audit rows:** `RENT_PAYMENT_DECISION`, `RENT_HOLD`, `TENANT_MANUAL_HOLD_UPDATE` and `RENT_SETTINGS_CHANGED`, by `admin:phase5-scenarios`.
- **Restored afterwards:** T-101 `manual_hold` = false; company payment methods = none.
- **2026-12-12:** C-DEMO-US and the P-100 move (same as main), plus 2 audit rows.

I can delete these rows or move the 2027 reminder dates back if you'd rather have a clean Rent page on dev.

## Not covered / limits
- **Voice (VAPI) and email conversations** about rent were not run. Both share the same pipeline and rent department as WhatsApp.
- **Real sends:** none. Live WhatsApp needs the three templates approved, and email needs the Gmail password (C5).
- **Partial payments in conversation:** "I paid 20,000" records 20,000. Staff can confirm a different amount on the Rent page; the remainder stays owed and reminders continue.
- **No receipt or bank matching:** a claim is checked by a person. Uploading a receipt is part of Phase 8 (documents).
- **Property search** still shows sale prices in "lakhs". That is listing data, not rent, so it is out of this phase.

## Open items
1. **Meta templates:** the rent templates (`rent_due_reminder`, `rent_overdue_reminder`, `rent_payment_update`) and the renewal templates are in review. Once approved, set `WHATSAPP_TEMPLATE_RENT_DUE`, `_OVERDUE` and `_UPDATE`.
2. ~~Migration 016 on main~~: applied 2026-12-12 (backup `backup-before-016`).
3. **Real payment methods for C-DEFAULT:** an admin can now add them on the Rent page. Until then tenants are told the team will share them. C-DEMO-US has sample methods only.
4. **Scheduler in production:** Phase 10. Until then the scan runs only when triggered (`POST /api/v1/workflows/rent-reminder/run`, job `rent_reminder_scan`).
5. **Document upload:** Phase 8.
