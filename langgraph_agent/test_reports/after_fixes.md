# Elarion — Test Run After Fixes

Date: 2026-11-25 · Branch: `hamza-feature` @ `0b8e92e8` · same sandbox as `baseline.md`
(DATABASE_URL overridden to an unreachable address, all outbound channel keys blanked).

## Commits

| Commit | Change |
|---|---|
| `360e8b36` | chore: add `elarion_cli.py` as provided (so later CLI changes are reviewable diffs) |
| `4ef83acf` | fix 1: rent reminder actually dispatches (WhatsApp/email via `dispatch_reminder`), real `notification_status`; escalation alerts manager via `AlertService` → `TEAM_ALERT_WEBHOOK_URL` |
| `4979f995` | fix 2: department wrappers return real subgraph replies; renewal state carried across turns; chat rent-reminder crash fixed |
| `35befafa` | fix 3: far-overdue tenant with no Reminder #1 → `SEND_REMINDER_AND_ESCALATE` (notice + immediate manager flag); CLI case `overdue_no_reminder` |
| `0d4404b5` | fix 4: one English / Roman Urdu / Urdu emergency keyword list (`app/constants.py`), word-boundary matching, used by entry_router, orchestrator, priority_detection_node |
| `611b3328` | fix 5: canonical urgency `low/medium/high/emergency` + `normalize_urgency()` at every boundary; SLA monitor now catches `emergency` tickets |
| `d4f7c510` | cleanup: MCP client singletons — idempotent `connect()` under `asyncio.Lock` |
| `0b8e92e8` | cleanup: gitignore `elarion_realestate/` venv |

## Before / after

| Workflow / command | Before | After |
|---|---|---|
| `elarion_cli.py list` | PASS | PASS |
| `elarion_cli.py rent-reminder` | PASS 6/6 (sends were never attempted) | **PASS 7/7** (sends + manager alert verified, mocked) |
| `elarion_cli.py scenarios` | NOT RUN (needs dev DB) | NOT RUN (needs dev DB) |
| `elarion_cli.py job all --dry-run` | NOT RUN (needs dev DB) | NOT RUN (needs dev DB) |
| pytest rent reminder (`tests/test_rent_reminder.py`) | 3 pass | **7 pass** (+dispatch, failure/retry, escalation alert, overdue-no-reminder) |
| pytest department wrappers (new `test_department_nodes.py`) | — (chat rent-reminder crashed) | **4 pass** (multi-turn renewal, unknown tenant, real replies) |
| pytest emergency keywords (new) | — | **22 pass** |
| pytest urgency labels (new) | — | **17 pass** (incl. SLA monitor + orchestrator) |
| pytest MCP client lock (new) | — | **3 pass** |
| other renewal / lease / docs / escalation / maintenance stage tests | PASS | PASS (no regressions) |
| `tests/test_api.py`, `tests/test_full_text_flow.py` | ERROR | ERROR (pre-existing) |
| `tests/test_db.py` | ERROR | ERROR (pre-existing) |
| `tests/test_mcp_server.py` (7) | FAIL (env) | FAIL (env) |
| `tests/test_formatter_node.py` (2) | FAIL | FAIL (pre-existing) |
| `tests/test_automations_db.py` (2) | FAIL | FAIL (pre-existing) |
| `test_orchestrator.py`, `test_production_readiness.py` (5) | FAIL/ERROR | FAIL/ERROR (pre-existing) |
| **pytest total** | **115 passed, 16 failed, 5 errors** | **165 passed, 16 failed, 5 errors** |

## Still failing — root cause and proposed fix

| Test | Root cause | Proposed fix |
|---|---|---|
| `tests/test_mcp_server.py` (7) | Property search queries Neon; DB is blocked in the sandbox | Re-run with a dev-branch `DATABASE_URL` |
| `tests/test_api.py` | Imports `langgraph_agent.api`, which no longer exists (old port-8001 API) | Rewrite against `app.server:app` with FastAPI `TestClient`, or move to `_to_delete/` |
| `tests/test_full_text_flow.py` | Imports `app.graph` (removed) | Rewrite against `app.pipeline.invoke_pipeline`, or move to `_to_delete/` |
| `tests/test_db.py` | Module-level script (no test functions) querying an empty SQLite `properties` table | Convert to a pytest function with a seeded fixture, or delete |
| `tests/test_formatter_node.py` (2) | Fixtures patch `langgraph_agent.app.nodes.response_formatter_node.ChatGroq`; the node now returns "service unavailable" for that input shape — fixtures are stale | Update the fixture payload to the node's current `property_search_result` contract |
| `tests/test_automations_db.py` (2) | (a) id slugify turns `"Security & Access Check"` into `security__access_check` (double `_`); (b) update not visible on re-fetch with DB blocked | (a) collapse repeated `_` in the slug function in `database/automation_repository.py`; (b) re-run with dev DB |
| `test_orchestrator.py`, `test_production_readiness.py` (5) | Async functions without `@pytest.mark.asyncio`; `single_avg_time` is a return value, not a fixture — these are scripts | Add `pytestmark = pytest.mark.asyncio` and turn the shared value into a fixture, or rename to `run_*.py` so pytest doesn't collect them |
| `tests/test_gmail_auth.py` | Skipped on purpose (real SMTP login) | Run manually when you want to check credentials |

## Step 3 cleanup status

| Item | Status |
|---|---|
| `fix_pool.py` | Already gone — not found anywhere in the repo |
| `nodes_OLD_BACKUP.py.bak` | Already gone |
| Global `mcp_client` race condition | **Fixed** (`d4f7c510`) — shared `StdioMCPClientBase`, double-checked connect under `asyncio.Lock`, rollback on failure |
| `FAKE_TENANT_DB` in `faq/nodes/common.py` | Already gone — no references anywhere |
| Old `api.py` (port 8001) | Already gone — but `tests/test_api.py` still imports it (see above) |
| `.env` ignored / untracked | OK — ignored by `**/.env`; `git ls-files` shows only `.env.example` files |
| venv excluded | **Was not** — `elarion_realestate/` was untracked but not ignored. Fixed (`0b8e92e8`) |
| `app/orchestrator/faq`, `app/orchestrator/maintenance` | Confirmed dead: contain only `nodes/__pycache__/*.pyc`, no source. Left in place (report only) |

## Notes / behaviour changes to be aware of

- With real `WHATSAPP_*` / `RESEND_API_KEY` set, the daily `rent_reminder_scan` will now **really send** reminders.
  `elarion_cli.py rent-reminder` and `job --dry-run` mock every outbound channel (tenant + manager webhook); tests do the same.
- A failed dispatch no longer stamps `reminder_*_sent_at`, so the next daily scan retries.
- Chat rent questions reply in-chat and do not push a duplicate WhatsApp (`reply_in_chat`).
- Orchestrator now emits `urgency="emergency"` (not `"high"`) when a life-safety keyword is present.
- SLA monitor: `emergency` **and** `high` unassigned tickets get the 1 h SLA.

---

## Raw output

### python elarion_cli.py list

```
Chat workflows (python elarion_cli.py chat / scenarios):
  maintenance   -> 11-node graph, human approval interrupt
  faq           -> Pinecone RAG + property search MCP
  rent_renewal  -> intent classification (renew / vacate / negotiate)
  rent_reminder -> tenant rent message route
  fallback      -> unknown contact / escalation

Scenario groups: faq, maintenance, renewal, rent
Scenarios: maintenance_basic, maintenance_emergency_gas, maintenance_roman_urdu, emergency_roman_urdu, faq_pet_policy, faq_rent_payment, property_search, lease_renewal, rent_overdue_question

Rent reminder logic cases (python elarion_cli.py rent-reminder):
  paid, hold, day30, followup, escalate, overdue_no_reminder, already_escalated

Background jobs (python elarion_cli.py job <name>):
  rent_reminder_scan       Daily @ 08:00 AM   Daily automated scan evaluating overdue rent records and dispatching Day 30/35 reminders.
  lease_expiry_scan        Daily @ 07:00 AM   Daily proactive scan detecting active leases approaching 90, 60, 30, and 7-day expiry windows.
  renewal_reminder_scan    Daily @ 08:30 AM   Daily renewal reminder stage dispatch scan notifying tenants of approaching lease milestones.
  maintenance_sla_monitor  Hourly             Hourly monitor checking for unassigned emergency (>1h) and standard (>24h) maintenance tickets.
EXIT=0
```

### python elarion_cli.py rent-reminder

```
[ALERT DISPATCHED] [HIGH] RENT_ARREARS_ESCALATION: Tenant Test Tenant (T-TEST) is 7 days overdue (PKR 45,000.00). Human manager intervention required. | Metadata: {'alert_type': 'HUMAN_TRANSFER_OVERDUE_RENT_DAY36', 'tenant_id': 'T-TEST', 'tenant_name': 'Test Tenant', 'property_address': 'Unit 204, Test Tower', 'rent_amount': 45000.0, 'due_date': '2026-07-29', 'joining_date': None, 'days_overdue': 7, 'reminder_30_sent': '2026-07-29', 'warning_31_35_sent': None, 'escalation_reason': 'Day 36 Threshold Reached: Rent remains unpaid past the 31-35 day warning window. Escalated directly to human manager.', 'recommended_actions': ['Initiate immediate direct phone call to tenant', 'Issue formal 48-hour notice of default', 'Schedule manager review']}
[ALERT DISPATCHED] [HIGH] RENT_ARREARS_ESCALATION: Tenant Test Tenant (T-TEST) is 8 days overdue (PKR 45,000.00). Human manager intervention required. | Metadata: {'alert_type': 'OVERDUE_RENT_NO_PRIOR_REMINDER', 'tenant_id': 'T-TEST', 'tenant_name': 'Test Tenant', 'property_address': 'Unit 204, Test Tower', 'rent_amount': 45000.0, 'due_date': '2026-07-28', 'joining_date': None, 'days_overdue': 8, 'reminder_30_sent': None, 'warning_31_35_sent': None, 'escalation_reason': 'Rent is 8 days overdue but no prior reminder had been sent. Reminder #1 was dispatched now (status=mocked); manager flagged for immediate review.', 'recommended_actions': ['Initiate immediate direct phone call to tenant', 'Issue formal 48-hour notice of default', 'Schedule manager review']}
PASS  paid               action=SKIP  expected=SKIP
      [payment_check_node] Tenant T-TEST: days_overdue=2, joining_date=None, days_since_joining=None
      [reminder_decision_node] Skipping tenant (paid=True, manual_hold=False)
PASS  hold               action=SKIP  expected=SKIP
      [payment_check_node] Tenant T-TEST: days_overdue=2, joining_date=None, days_since_joining=None
      [reminder_decision_node] Skipping tenant (paid=False, manual_hold=True)
PASS  day30              action=SEND_REMINDER  expected=SEND_REMINDER
      [payment_check_node] Tenant T-TEST: days_overdue=0, joining_date=None, days_since_joining=None
      [reminder_decision_node] Decision: SEND_REMINDER (Day 30 billing cycle due date reached, days_overdue=0)
      [reminder_send_node] Dispatched 30-Day Rent Reminder #1 to tenant T-TEST via whatsapp (mocked)
      [followup_tracker_node] Audited reminder status='reminder_sent' for tenant T-TEST
      notification_status=mocked  (mocked sends) [{'channel': 'whatsapp', 'recipient': '+920000000000', 'subject': 'Important: Rent Payment Due (30th Day Billing Cycle Notice)'}]
      (mocked DB write) {'tenant_id': 'T-TEST', 'last_reminder_status': 'reminder_sent', 'payment_status': 'reminder_sent', 'reminder_30_sent_at': '2026-08-05'}
PASS  followup           action=SEND_FOLLOWUP  expected=SEND_FOLLOWUP
      [payment_check_node] Tenant T-TEST: days_overdue=3, joining_date=None, days_since_joining=None
      [reminder_decision_node] Decision: SEND_FOLLOWUP (Days 31-35 warning window, days_since_reminder=3)
      [reminder_send_node] Dispatched Days 31-35 Warning Notice #2 to tenant T-TEST via whatsapp (mocked)
      [followup_tracker_node] Audited reminder status='followup_sent' for tenant T-TEST
      notification_status=mocked  (mocked sends) [{'channel': 'whatsapp', 'recipient': '+920000000000', 'subject': 'URGENT: Rent Unpaid Notice (Days 31-35 Overdue Window)'}]
      (mocked DB write) {'tenant_id': 'T-TEST', 'last_reminder_status': 'followup_sent', 'payment_status': 'followup_sent', 'reminder_5_sent_at': '2026-08-05'}
PASS  escalate           action=ESCALATE  expected=ESCALATE
      [payment_check_node] Tenant T-TEST: days_overdue=7, joining_date=None, days_since_joining=None
      [reminder_decision_node] Decision: ESCALATE (Day 36 threshold reached, days_since_reminder=7 > 5)
      [human_escalation_node] Day 36 direct human transfer executed for tenant T-TEST (manager alert: DISPATCHED)
      notification_status=manager_notified  (mocked sends) [{'channel': 'manager_webhook', 'message': 'Tenant Test Tenant (T-TEST) is 7 days overdue (PKR 45,000.00). Human manager intervention required.'}]
      (mocked DB write) {'tenant_id': 'T-TEST', 'last_reminder_status': 'escalated', 'human_escalated': True, 'escalation_reason': 'Day 36 Threshold Reached: Rent remains unpaid past the 31-35 day warning window. Escalated directly to human manager.', 'payment_status': 'escalated'}
PASS  overdue_no_reminder action=SEND_REMINDER_AND_ESCALATE  expected=SEND_REMINDER_AND_ESCALATE
      [payment_check_node] Tenant T-TEST: days_overdue=8, joining_date=None, days_since_joining=None
      [reminder_decision_node] Decision: SEND_REMINDER_AND_ESCALATE (days_overdue=8 >= 6 but Reminder #1 was never sent)
      [reminder_send_node] Dispatched 30-Day Rent Reminder #1 to tenant T-TEST via whatsapp (mocked)
      [followup_tracker_node] Audited reminder status='reminder_sent' for tenant T-TEST
      [human_escalation_node] Day 36 direct human transfer executed for tenant T-TEST (manager alert: DISPATCHED)
      notification_status=manager_notified  (mocked sends) [{'channel': 'whatsapp', 'recipient': '+920000000000', 'subject': 'Important: Rent Payment Due (30th Day Billing Cycle Notice)'}, {'channel': 'manager_webhook', 'message': 'Tenant Test Tenant (T-TEST) is 8 days overdue (PKR 45,000.00). Human manager intervention required.'}]
      (mocked DB write) {'tenant_id': 'T-TEST', 'last_reminder_status': 'escalated', 'human_escalated': True, 'escalation_reason': 'Rent is 8 days overdue but no prior reminder had been sent. Reminder #1 was dispatched now (status=mocked); manager flagged for immediate review.', 'payment_status': 'escalated'}
PASS  already_escalated  action=SKIP  expected=SKIP
      [payment_check_node] Tenant T-TEST: days_overdue=10, joining_date=None, days_since_joining=None
      [reminder_decision_node] Decision: SKIP (no rule action required)

7/7 passed
EXIT=0
```

### pytest (summary + failures)

```
E   ModuleNotFoundError: No module named 'langgraph_agent.api'
E   sqlite3.OperationalError: no such table: properties
E   ModuleNotFoundError: No module named 'app.graph'
E   AssertionError: GMAIL_APP_PASSWORD is missing!
E   assert ''
E       fixture 'single_avg_time' not found
E       AssertionError: assert ['Emergency d... unavailable'] == ['Updated Eme... PM sign-off']
E         
E         At index 0 diff: 'Emergency detected (e.g., flood)' != 'Updated Emergency Rule (e.g., flood)'
E         Left contains one more item: 'Primary vendor unavailable'
E         Use -v to get more diff
E       AssertionError: assert 'security__access_check' == 'security_access_check'
E         
E         - security_access_check
E         + security__access_check
E         ?         +
E               assert "I'm sorry, b... unavailable." == 'I found two ...nterests you?'
E                 
E                 - I found two properties. The first is a three bed house in Gulberg three for one hundred and eighty lakhs contact Ahmed Malik. The second is a two bed apartment in DHA for one hundred and fifty lakhs c
E                 + I'm sorry, but the property search service is temporarily unavailable.
E               assert "I'm sorry, b... unavailable." == 'I found 1 pr...nterests you?'
E                 
E                 + I'm sorry, but the property search service is temporarily unavailable.
E                 - I found 1 property! 
E                 -  Title: Test House() 
E                 - Which one interests you?
E       AssertionError: assert 'error' == 'success'
E         
E         - success
E         + error
E       AssertionError: assert 'error' == 'no_results'
E         
E         - no_results
E         + error
E       KeyError: 'property'
E       AssertionError: assert 'error' in ['success', 'no_results']
E       AssertionError: assert 'error' == 'success'
E         
E         - success
E         + error
E       KeyError: 'cities'
E       AssertionError: assert 'error' == 'no_results'
E         
E         - no_results
E         + error
FAILED tests/test_automations_db.py::test_update_automation_db - AssertionErr...
FAILED tests/test_automations_db.py::test_create_custom_automation_db - Asser...
FAILED tests/test_formatter_node.py::test_formatter_success_mcp_result - asse...
FAILED tests/test_formatter_node.py::test_formatter_no_markdown_characters - ...
FAILED tests/test_mcp_server.py::test_search_lahore_house - AssertionError: a...
FAILED tests/test_mcp_server.py::test_search_no_results - AssertionError: ass...
FAILED tests/test_mcp_server.py::test_get_property_details - KeyError: 'prope...
FAILED tests/test_mcp_server.py::test_budget_crore - AssertionError: assert '...
FAILED tests/test_mcp_server.py::test_peshawar_properties - AssertionError: a...
FAILED tests/test_mcp_server.py::test_get_cities - KeyError: 'cities'
FAILED tests/test_mcp_server.py::test_budget_no_match - AssertionError: asser...
FAILED langgraph_agent/test_orchestrator.py::test_identification_node - Faile...
FAILED langgraph_agent/test_orchestrator.py::test_orchestrator - Failed: asyn...
FAILED langgraph_agent/test_production_readiness.py::test_a_latency - Failed:...
FAILED langgraph_agent/test_production_readiness.py::test_c_fallback - Failed...
FAILED langgraph_agent/test_production_readiness.py::test_d_consistency - Fai...
ERROR tests/test_api.py
ERROR tests/test_db.py - sqlite3.OperationalError: no such table: properties
ERROR tests/test_full_text_flow.py
ERROR langgraph_agent/tests/test_gmail_auth.py - AssertionError: GMAIL_APP_PA...
ERROR langgraph_agent/test_production_readiness.py::test_b_concurrency
16 failed, 165 passed, 2 warnings, 5 errors in 647.26s (0:10:47)
```


---

# Round 2 — dev-branch DB + all broken test files fixed

Run against the Neon **dev branch** (`ep-broad-dew`, passed only as an env var; not written to any file).
Messaging keys still blanked; job dispatch mocked (`--dry-run`).

## Before / after (all rounds)

| Workflow / command | Baseline | Round 1 (DB blocked) | **Round 2 (dev DB)** |
|---|---|---|---|
| `elarion_cli.py list` | PASS | PASS | PASS |
| `elarion_cli.py rent-reminder` | 6/6 | 7/7 | 7/7 |
| `elarion_cli.py scenarios` | not run | not run | **6/9 PASS** — 3 FAQ scenarios fail only on Groq 401 (invalid key) |
| `elarion_cli.py job all --dry-run` | not run | not run | **4/4 SUCCESS** (rent 0 tenants, lease 6 scanned, renewal 15 reminders MOCKED, SLA monitor OK after migration 006) |
| pytest | 115 pass / 16 fail / 5 err | 165 / 16 / 5 | **211 pass / 0 fail / 0 err / 12 skipped** |

Skipped: 10 live-LLM tests (invalid `GROQ_API_KEY`), 2 Gmail login tests (opt-in `RUN_GMAIL_AUTH_TEST=1`).

## Scenario detail (dev DB)

| Scenario | Result | Reply / note |
|---|---|---|
| maintenance_basic | PASS | slot-filling (name → unit → issue type) |
| maintenance_emergency_gas | PASS | intent=maintenance, urgency=emergency, escalated to human |
| maintenance_roman_urdu | PASS | intent=maintenance |
| emergency_roman_urdu ("gas ki boo") | PASS | urgency=emergency, escalated to human |
| faq_pet_policy | FAIL (key) | FAQ RAG needs Groq → 401 Invalid API Key |
| faq_rent_payment | FAIL (key) | same |
| property_search | FAIL (key) | same |
| lease_renewal | PASS | routed to rent_renewal, real reply ("passed your renewal request to your property manager") |
| rent_overdue_question | PASS | routed to rent_reminder, real reply (no rent account for this test number) |

Note: maintenance and emergency scenarios pass **with the LLM down** because of the new deterministic fallback.

## Round 2 commits

| Commit | Change |
|---|---|
| `30b5a42b` | orchestrator: keyword safety nets survive LLM failure (gas leak no longer → "general"); `rent_renewal` / `rent_reminder` intents now reachable |
| `d3e07471` | property search: create + seed SQLite `properties` table on first use (was "no such table" on every search) |
| `4d6ee61d` | formatter: missing `import os` turned every property result into "service unavailable" |
| `4b0b415b` | test: rewrite `test_api.py` (current FastAPI app) and `test_full_text_flow.py` (real pipeline e2e) |
| `e24e4915` | automations: `security__access_check` → `security_access_check` slug |
| `01f3cdbe` | test: `test_orchestrator.py` / `test_production_readiness.py` are real pytest tests (live ones auto-skip) |
| `3d9b700c` | test: `test_gmail_auth.py` opt-in, no longer breaks collection |
| `abb265a5` | maintenance SLA: missing migration `006` (`last_escalated_at`, `escalation_level`); job now fails loudly instead of reporting SUCCESS |
| `18f7a34c` | MCP: disconnect clients in LIFO order (anyio cancel-scope leak) |

## Still not passing — cause and fix

| Item | Cause | Fix |
|---|---|---|
| 3 FAQ scenarios + 10 live tests | `GROQ_API_KEY` in `langgraph_agent/.env` is rejected by Groq (401 Invalid API Key) | Create a new key at console.groq.com, put it in `.env`, re-run |
| `rent_reminder_scan` scans 0 tenants | Rent reminder data lives in local SQLite `elarion.db`, whose `tenants` table is empty (not in Neon) | Seed it (`database.rent_models.seed_sample_tenants`) or move rent records to Postgres — a design decision |

## Things to know

- **Migration 006 must also be applied to production** (`python database/migrations/run_migration.py` against main) or the SLA monitor keeps failing there. It was applied to the dev branch only.
- `elarion.db` (gitignored) now contains the seeded `properties` listings table; the `tenants` table was untouched (a backup was taken first).
- `mcp_servers/property_search/server.py` commit includes your previously uncommitted 3-line `sys.path` fix (needed for the server to import).
- Your uncommitted change to `database/automation_repository.py` (env-file order) was **not** committed — only the slug fix was staged.
- The dev DB password appeared in chat — consider rotating it.

### Round 2 raw: scenarios (dev DB)

```
=== maintenance_basic  (user=test_maintenance_basic_090e) ===
You: My kitchen sink is leaking under the cabinet
Elarion: Could you please provide your full name?
   [intent=maintenance | urgency=medium | action=routed_to_maintenance_workflow | active_department=maintenance | tenant=unknown | 10.4s]
You: Yes, you can enter when I'm not home
Elarion: Could you please confirm your property or unit number?
   [intent=maintenance | urgency=medium | action=routed_to_maintenance_workflow | active_department=maintenance | tenant=unknown | 3.1s]
You: No pets
Elarion: What type of issue are you experiencing (e.g., plumbing, electrical, HVAC, appliance)?
   [intent=maintenance | urgency=medium | action=routed_to_maintenance_workflow | active_department=maintenance | tenant=unknown | 3.7s]
   PASS intent: got=maintenance expected=['maintenance']
=== maintenance_emergency_gas  (user=test_maintenance_emergency_gas_2daf) ===
You: I smell gas in my apartment, it's very strong
Elarion: This sounds like an emergency. I am escalating this to a live human manager immediately. Please stay on the line.
   [intent=maintenance | urgency=emergency | action=routed_to_maintenance_workflow | tenant=unknown | 5.9s]
   PASS intent: got=maintenance expected=['maintenance', 'emergency']
   PASS urgency: got=emergency expected=['emergency']
=== maintenance_roman_urdu  (user=test_maintenance_roman_urdu_1daf) ===
You: Mere bathroom ka nalka toot gaya hai, pani bahar aa raha hai
Elarion: Could you please provide your full name?
   [intent=maintenance | urgency=medium | action=routed_to_maintenance_workflow | active_department=maintenance | tenant=unknown | 5.9s]
   PASS intent: got=maintenance expected=['maintenance']
=== emergency_roman_urdu  (user=test_emergency_roman_urdu_395d) ===
You: Kitchen mein gas ki boo aa rahi hai, jaldi kisi ko bhejo
Elarion: This sounds like an emergency. I am escalating this to a live human manager immediately. Please stay on the line.
   [intent=maintenance | urgency=emergency | action=routed_to_maintenance_workflow | tenant=unknown | 6.2s]
   PASS intent: got=maintenance expected=['maintenance', 'emergency']
   PASS urgency: got=emergency expected=['emergency']
=== faq_pet_policy  (user=test_faq_pet_policy_9820) ===
You: What is your pet policy? Can I keep a cat?
   ERROR: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
   FAIL no_error: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
=== faq_rent_payment  (user=test_faq_rent_payment_0b3d) ===
You: How do I pay my rent online?
   ERROR: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
   FAIL no_error: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
=== property_search  (user=test_property_search_0495) ===
You: Do you have any 2 bedroom flats available for rent?
   ERROR: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
   FAIL no_error: AuthenticationError: Error code: 401 - {'error': {'message': 'Invalid API Key', 'type': 'invalid_request_error', 'code': 'invalid_api_key'}}
=== lease_renewal  (user=test_lease_renewal_f1f6) ===
You: My lease ends next month, I want to renew it for another year
Elarion: Thank you for confirming. I've passed your renewal request to your property manager, who will review it and get back to you with the renewal terms shortly.
   [intent=rent_renewal | urgency=medium | action=routed_to_rent_renewal_workflow | tenant=unknown | 6.1s]
   PASS intent: got=rent_renewal expected=['rent_renewal', 'lease_renewal']
=== rent_overdue_question  (user=test_rent_overdue_question_e3a5) ===
You: I got a reminder that my rent is overdue, I will pay on Friday
Elarion: I couldn't find a rent account linked to this number. Please share your full name and unit number so our team can check your rent status.
   [intent=rent_reminder | urgency=medium | action=routed_to_rent_reminder_workflow | tenant=unknown | 3.4s]
   PASS intent: got=rent_reminder expected=['rent_reminder', 'rent_overdue', 'billing', 'faq']
```

### Round 2 raw: job all --dry-run (dev DB)

```
=== job: rent_reminder_scan ===
status=SUCCESS attempts=1 duration=1027.45ms
  "records_scanned": 0,
  "reminders_sent": 0,
=== job: lease_expiry_scan ===
status=SUCCESS attempts=1 duration=27010.45ms
  "leases_scanned": 6,
  "errors_count": 0,
  "error_details": []
=== job: renewal_reminder_scan ===
status=SUCCESS attempts=1 duration=41437.72ms
  "events_scanned": 15,
  "reminders_sent": 15,
  "errors_count": 0,
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
      "error": null
=== job: maintenance_sla_monitor ===
```

### Round 2 raw: pytest (dev DB)

```
SKIPPED [1] tests\test_full_text_flow.py:90: needs a valid GROQ_API_KEY
SKIPPED [1] langgraph_agent\tests\test_gmail_auth.py:33: opt-in: set RUN_GMAIL_AUTH_TEST=1 to log in to the real Gmail account
SKIPPED [1] langgraph_agent\tests\test_gmail_auth.py:46: opt-in: set RUN_GMAIL_AUTH_TEST=1 to log in to the real Gmail account
SKIPPED [6] langgraph_agent\test_orchestrator.py:104: needs a valid GROQ_API_KEY (live LLM test)
SKIPPED [1] langgraph_agent\test_production_readiness.py:58: needs a valid GROQ_API_KEY (live LLM test)
SKIPPED [1] langgraph_agent\test_production_readiness.py:68: needs a valid GROQ_API_KEY (live LLM test)
SKIPPED [1] langgraph_agent\test_production_readiness.py:97: needs a valid GROQ_API_KEY (live LLM test)
211 passed, 12 skipped, 3 warnings in 71.59s (0:01:11)
```
