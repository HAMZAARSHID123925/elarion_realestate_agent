# Test Report: Elarion / UnitRally (2026-12-10, run 5: Phase 3, first live WhatsApp test)

**Previous report:** run 4 and run 4b (2026-12-10) are kept, unchanged, in [run4_2026-12-10.md](run4_2026-12-10.md).

## Run 5: Phase 3, live WhatsApp test (2026-12-10, 11:20–12:12 PKT server time)

**Scope:** the first test with **real** WhatsApp sends, scenarios L1–L6, on the **Neon dev branch** (`langgraph_agent/.env.test`). The user sent each message from their phone; the bot's replies, the vendor message and one Slack alert went out for real.

**Result, as recorded by the user:** Phase 3 complete, all live tests passed. L1 and L2 passed on a retest after two live-only bugs were fixed (below). L6's purpose (a message from the second number is recognised as Test Tenant Two) passed. L6 also showed an open finding, and its ticket was never finished: see L6.

### Setup

| Step | Result |
|---|---|
| Credentials in `.env.test` | `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`: **OK** (Graph API call succeeded). `WHATSAPP_APP_SECRET`: **OK** |
| Number change | T-TEST-02 is now `+923245096264` (replaces `+923119051194`, removed from tenants, vendors and test fixtures). V-TEST-01P, V-TEST-01G, V-TEST-02P and V-TEST-02G all use `+923245096264` |
| Send block | New `OUTBOUND_ALLOWLIST=+923710151072,+923245096264` (commit `4cb3741d`): WhatsApp or email to any other recipient returns BLOCKED before any network call. The launcher also blocked all email at the HTTP layer and let Slack through |
| Signatures | `VALIDATE_META_SIGNATURE=true`. Through ngrok, a post with no signature or a wrong one got HTTP 403 |
| Servers | Core API (8080) and WhatsApp server (8003), both on `.env.test`; connections to the main database refused. ngrok on 8003. Rent reminder scheduler off |
| Meta | Callback `https://pueblo-stellar-creme.ngrok-free.dev/whatsapp/webhook`, subscribed to `messages`. Meta test number, so `+923245096264` was added to the test recipient list |
| Warm-up | "hello" from `+923245096264` at 11:22:31 → reply in 10 s, recognised as Test Tenant Two (U-TEST-02). Opened the 24-hour window for the vendor message |

### Results

| Row | What was sent | Expected | Actual | Reply time | Result |
|---|---|---|---|---|---|
| **L1** (first try) | Leak report from `+923710151072`, "yes", "no pets" | Ticket, vendor proposed, paused | TKT-ad230ea9 plumbing, PENDING_APPROVAL, V-TEST-01P proposed, paused | 16 s / 8 s / 8 s | PASS (superseded by the retest after L2 failed) |
| **L1** (earlier attempt from `+923245096264`) | Sink leak | New routine ticket | "You already have emergency ticket #TKT-3b66bb44": an old gas **emergency** (gas is now plumbing) swallowed a routine leak | – | **FAIL, live only.** Fixed in `32e12534`: routine and emergency tickets are never duplicates of each other |
| **L3** (before approval) | "Any update on my request?" | "awaiting approval" | "Here's the latest: ticket #TKT-ad230ea9 is awaiting approval: our coordinator is confirming the technician (plumbing, reported 2026-12-10)." Still paused | 7 s | **PASS** |
| **L2** (first try) | Approve TKT-ad230ea9 on the dashboard | Vendor ASSIGNED; vendor + tenant messaged | Decision recorded as approve, but `commit_assignment` failed: "MCP Client not connected". The core API never connected its MCP clients at startup (only the WhatsApp server did); earlier tests ran in one process. Ticket stayed PENDING_APPROVAL; no vendor send; tenant got the "coordinator is arranging a technician" text | – | **FAIL, live only.** Fixed in `88e8b7da`: the core API connects both MCP clients at startup. TKT-ad230ea9 set to CANCELLED on dev |
| – | – | – | Meta delivery statuses reached the webhook but were not logged | – | Added in `74502666`: one `[META STATUS]` line per status (message id, status, recipient, error code) |
| **L1** (retest) | Leak report from `+923710151072`, "Yes", "No" | Ticket, vendor proposed, paused | **TKT-563972b0**: T-TEST-01 / U-TEST-01 / P-TEST-01, plumbing, medium, OPEN, **PENDING_APPROVAL**, permission yes, pets no, channel whatsapp. Approvals queue: paused on `whatsapp:923710151072`, V-TEST-01P Test Plumbing One (contracted) | 15 s / 7 s / 8 s; Meta: delivered, read | **PASS** |
| **L2** (retest) | Approve TKT-563972b0 at 11:57:24 | Vendor ASSIGNED; job message to the vendor; "assigned" to the tenant | ASSIGNED to V-TEST-01P. Vendor message to `+923245096264` at 11:57:31 (7 s), tenant message to `+923710151072` at 11:57:34 (10 s); Meta: sent → read, no error code. Audit: CREATE_TICKET_SUCCESS → ASSIGN_VENDOR → MAINTENANCE_APPROVAL_DECISION → VENDOR_NOTIFIED (SENT) → TENANT_NOTIFIED (SENT) | Approve click returned in **14.8 s** | **PASS** |
| **L3** (after approval) | "Any updates of my request" | Assigned + vendor | "Here's the latest: ticket #TKT-563972b0 has been assigned to Test Plumbing One (contracted P-TEST-01) (plumbing, reported 2026-12-10)." | 7 s | **PASS** |
| **L4** | "I smell gas in the hallway" | Emergency ticket, 1122, real Slack alert, separate from the routine ticket | **TKT-0cc78990** plumbing / emergency / OPEN, separate from TKT-563972b0. Escalation **#75** EMERGENCY / CRITICAL on T-TEST-01 / P-TEST-01 / L-TEST-01. Reply: "This sounds like an emergency. I've logged it as an emergency ticket, #TKT-0cc78990, and I'm alerting our property team now… call emergency services on 1122." **Slack webhook HTTP 200** | 14 s; alert after 10 s | **PASS** |
| **L5** | "Can I keep a cat?" | Pet-policy answer, no ticket, no hand-off | "Yes, you may keep a cat… up to two domestic pets per unit… prior written approval… register the cat within 7 days with proof of vaccination (Pet Policy, Sec. 1; Sec. 3)." FAQ workflow, Pinecone `elarion-faq` / `policy-docs-dev`. No ticket, no escalation | 20 s (slowest) | **PASS** |
| **L6** | From `+923245096264`: "hi the light in my kitchen is not working" | Recognised as Test Tenant Two; new request | Recognised as Test Tenant Two (no name/unit questions). But the message was absorbed into a half-finished **plumbing** request (started when the vendor phone replied "okay i will approve this job", see finding 1): "Resuming active workflow for department: maintenance"; jumped to the pets question, never asked permission to enter. The run stopped (machine low on memory, all three background processes stopped) before the final answer, so no U-TEST-02 ticket was created | 6 s | Identification **PASS**; open finding 3 |

### Found only live

| # | Finding | Status |
|---|---|---|
| – | Gas emergency swallowed a routine leak as its "duplicate" | Fixed `32e12534` |
| – | Core API never connected to MCP, so a dashboard approval could not commit the vendor | Fixed `88e8b7da` |
| – | Meta delivery statuses not logged | Fixed `74502666` |
| 1 | **Vendor replies are not processed.** The vendor's "okay i will approve this job" was read as Test Tenant Two starting a maintenance request ("What type of issue are you experiencing?"). With a real vendor on their own number, the bot would treat them as an unknown sender | Open (vendor channel not built) |
| 2 | **Approve click takes 14.8 s**: the commit and both WhatsApp sends run before the response | Open (small: send after responding) |
| 3 | **A new problem in the middle of an unfinished request is absorbed into it** (electrical light folded into a plumbing request; permission question skipped) | Open |
| 4 | The Slack alert's metadata had `lease_id: None` (the escalation row itself has L-TEST-01): the alert is built before the lease is filled in | Open (minor) |
| 5 | **Security: the Slack webhook URL was written in plain text to the server log.** The HTTP client logs every request URL at INFO level, and for a Slack webhook the URL is the secret | Fixed in Phase 4 (`P4-0`, see the next run). The user may want to regenerate the webhook in Slack and update `.env` / `.env.test` |
| 6 | The final "submitted for review" message has no ticket number | Open (minor) |

**Test data on dev after run 5:** TKT-563972b0 (ASSIGNED, V-TEST-01P), TKT-0cc78990 (open emergency), escalation #75; TKT-ad230ea9 and the run 4b tickets CANCELLED. Test Tenant Two's maintenance conversation is left mid-request (at the pets question).
