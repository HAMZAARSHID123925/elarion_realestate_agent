# Elarion – AI Property Management Operations Layer: Project Status Audit

**Audit Date:** 2026-11-25  
**Scope:** Full-repository, evidence-based audit against the 5-Layer Elarion Blueprint (`d:\realestate_agent`).  
**Verification Basis:** Direct inspection of source files, `.env` / `.env.example`, database schema/migrations, frontend pages, and live command checks (`npx tsc --noEmit`, `unittest` discovery). No code was modified during this audit.

---

## 1. Executive Summary

- **Overall Blueprint Completion:** **58% (Item-Weighted: 16.10 / 28 items)** | **60% (Equal Layer Average)**
- **Summary:** The core AI engine is strong—Layer 2 Orchestration (94%) and the Maintenance, FAQ, Rent Reminder, and Lease Renewal LangGraph subgraphs are genuinely built, backed by Neon PostgreSQL, FastMCP stdio servers, and a TypeScript-clean Next.js 14 manager dashboard. However, the platform is **not yet end-to-end production-ready** against the full blueprint: Owner Reporting/Approvals, Owner/Vendor inbound channels, public web forms, external PMS/CRM integrations, and invoice/photo capture are either stubbed or not started. Additionally, live tests could not run because `pytest` is missing from the active `elarion_realestate` venv and `langgraph_agent/.venv` is broken, while `langgraph_agent/.env` currently has an invalid `GROQ_API_KEY`, empty email credentials, and a mismatched WhatsApp Phone Number ID.

### How Percentages Were Calculated
Every blueprint item across all 5 layers (**28 distinct items**) was scored strictly on observed code and runtime evidence:
- **✅ Done (`0.90–1.00`):** Implemented and wired end-to-end into `pipeline.py` / `server.py` / `frontend` with real DB persistence.
- **🟡 Partial (`0.15–0.75`):** Code exists, but is incomplete, falls back to mocks, has `TODO`s, lacks UI/webhook wiring, or is blocked by missing/misconfigured `.env` wiring.
- **❌ Not Started (`0.00–0.10`):** Absent, empty 0-byte placeholder, or disabled `"Coming Soon"` UI.

| Layer | Items | Sum of Scores | Layer % |
| :--- | :---: | :---: | :---: |
| 1. Input Channels | 7 | 2.80 / 7.00 | **40%** |
| 2. AI Orchestration Layer | 6 | 5.65 / 6.00 | **94%** |
| 3. Core Automated Workflows | 5 | 3.20 / 5.00 | **64%** |
| 4. Human & System Connections | 7 | 2.50 / 7.00 | **36%** |
| 5. Outputs & Data/Reporting Loop | 3 | 1.95 / 3.00 | **65%** |
| **Total (Item-Weighted)** | **28** | **16.10 / 28.00** | **57.5% (~58%)** |

---

## 2. Tech Stack & Architecture

- **AI & Orchestration:** Python 3.11, LangGraph (`1.2.11`), LangChain Groq (`ChatGroq` using `openai/gpt-oss-120b` / `openai/gpt-oss-20b`), `AsyncPostgresSaver` (`langgraph-checkpoint-postgres 3.1.2`).
- **Channel Servers & Core API:** FastAPI (`0.141.1`) + Uvicorn:
  - Core REST API: `langgraph_agent/run_server.py` → `app/server.py` (Port `8080`)
  - WhatsApp Webhook (Meta Cloud API): `langgraph_agent/whatsapp_server.py` → `input_channels/whatsapp_server.py` (Port `8003`)
  - Voice Webhook (VAPI Custom LLM SSE): `langgraph_agent/vapi_server.py` → `input_channels/vapi_server.py` (Port `8002`)
  - Email Webhook (Resend): `langgraph_agent/email_server.py` → `input_channels/email_server.py` (default Port `8004`, overridden to `8002` in `.env`)
  - Direct Gmail Poller (IMAP/SMTP): `langgraph_agent/gmail_server.py` → `input_channels/gmail_service.py`
- **Tooling (MCP):** `mcp` (`FastMCP` over stdio):
  - `langgraph_agent/mcp_server.py` (`MaintenanceServer`)
  - `mcp_servers/property_search/server.py` (Property Search & RAG)
- **Database:** Managed Neon PostgreSQL via `psycopg_pool.AsyncConnectionPool` (`database/pool.py`) + 12 SQL migrations (`database/migrations/`).
- **FAQ / RAG:** Pinecone vector DB + Google Gemini embeddings (`app/core_workflows/faq/`).
- **Frontend:** Next.js `14.2.15` (App Router), React `18.3.1`, TypeScript `5.6.3`, Tailwind CSS `3.4.14`, Lucide icons (`frontend/`, Port `3000`).
- **Background Scheduler:** `PlatformJobScheduler` (`app/jobs/scheduler.py`) with `JOB_REGISTRY` (`app/jobs/registry.py`).

```mermaid
flowchart LR
    subgraph L1["1. Input Channels"]
        WA["WhatsApp\n(Port 8003)"]
        VAPI["VAPI Voice\n(Port 8002)"]
        EM["Resend / Gmail\n(Port 8004 / IMAP)"]
    end

    subgraph L2["2. Master Pipeline & Orchestrator"]
        PIPE["handle_request()\n(app/pipeline.py)"]
        ORCH["Orchestrator Graph\nID -> Classify -> Rules"]
        CHK[("AsyncPostgresSaver\nCheckpointer")]
    end

    subgraph L3["3. Core Workflows (Subgraphs)"]
        MAINT["Maintenance (11 nodes)"]
        RENT["Rent Reminder"]
        FAQ["FAQ & Property RAG"]
        RENEW["Rent Renewal"]
    end

    subgraph L4["4. MCP & Data"]
        MCP["FastMCP (stdio)\nmcp_server.py / property_search"]
        PG[("Neon PostgreSQL\n+ Pinecone")]
    end

    subgraph L5["5. API & Dashboard"]
        API["FastAPI Core API\n(Port 8080)"]
        UI["Next.js 14 Dashboard\n(Port 3000)"]
    end

    WA & VAPI & EM --> PIPE
    PIPE <--> CHK
    PIPE --> ORCH
    ORCH -->|department_router| MAINT & RENT & FAQ & RENEW
    ORCH & MAINT & FAQ <--> MCP
    MCP <--> PG
    RENT & RENEW <--> PG
    PG <--> API <--> UI
```

---

## 3. Layer-by-Layer Status

### Layer 1: Input Channels — **40%**

| Blueprint Item | Status | Evidence / Files | Notes |
| :--- | :---: | :--- | :--- |
| Tenant WhatsApp | 🟡 Partial (75%) | `langgraph_agent/input_channels/whatsapp_server.py` (`whatsapp_webhook`, `GET/POST /whatsapp/webhook`), `app/pipeline.py` (`handle_request`) | Fully wired with rate limiting and HMAC signature validation code. Marked Partial because `VALIDATE_META_SIGNATURE="false"` in `.env`, and live check against `WHATSAPP_PHONE_NUMBER_ID=1265277109997990` returned HTTP 400 (mismatch with active `M Saad` token). |
| Email | 🟡 Partial (75%) | `langgraph_agent/input_channels/gmail_service.py` (`GmailService`), `langgraph_agent/input_channels/email_server.py` (`POST /email/webhook`) | Quote stripping, loop prevention, and threaded replies are built. Marked Partial because `GMAIL_APP_PASSWORD` and `RESEND_API_KEY` are both `""` in `.env` (outbound falls back to `[Mock Resend Outbound]`), and `.env` sets `EMAIL_SERVER_PORT="8002"` which collides with `vapi_server.py`. |
| Calls / Staff entry (voice) | ✅ Done (90%) | `langgraph_agent/input_channels/vapi_server.py` (`vapi_chat_completions`), `langgraph_agent/app/api/routers/pipeline.py` (`POST /api/v1/pipeline/message`) | OpenAI-compatible SSE + non-streaming VAPI endpoint wired to `handle_request()`. Staff entry available via REST `/api/v1/pipeline/message`. |
| Website / Maintenance form | 🟡 Partial (40%) | `langgraph_agent/app/api/routers/maintenance.py`, `frontend/components/` | Backend REST API accepts maintenance payloads, but there is no public tenant-facing web maintenance form in `frontend/app/`. |
| Tenant portal / existing PMS | ❌ Not started (0%) | — | No tenant-facing portal and no external PMS integration (AppFolio, Buildium, Yardi). |
| Owner messages | ❌ Not started (0%) | `langgraph_agent/app/orchestrator/nodes.py` (`identification_node`) | `identification_node` only assigns `role="tenant"` or `role="guest"`. No owner lookup or routing exists. |
| Vendor messages | ❌ Not started (0%) | — | No inbound vendor reply handler (e.g., job accept/complete via WhatsApp/SMS). |

### Layer 2: AI Orchestration Layer — **94%**

| Blueprint Item | Status | Evidence / Files | Notes |
| :--- | :---: | :--- | :--- |
| Tenant / Property identification | ✅ Done (100%) | `langgraph_agent/app/orchestrator/nodes.py` (`identification_node`, lines 97–155; secondary lookup lines 266–316) | Calls MCP `lookup_tenant`, `lookup_tenant_by_name`, `lookup_tenant_by_unit`; retains verified profile in thread state; fails closed to `guest`. |
| Intent & issue classification | ✅ Done (95%) | `langgraph_agent/app/orchestrator/nodes.py` (`classify_and_extract_node`, lines 157–351) | Single `ChatGroq` call + deterministic keyword overrides (`MAINTENANCE_KEYWORDS`, `keyword_rent_intent`, `FALLBACK_MAINTENANCE_KEYWORDS`). Note: `.env` currently has an invalid `GROQ_API_KEY` (401), causing live runs to fall back to keyword-only triage. |
| Urgency detection | ✅ Done (100%) | `langgraph_agent/app/constants.py` (`is_emergency_text`), `nodes.py` (lines 247–260), `maintenance/nodes/priority_detection_node.py` | Enforces life-safety keywords (`emergency`) and downgrades LLM false-positive `high` to `medium` when no life-safety keywords are present. |
| Data extraction | ✅ Done (100%) | `langgraph_agent/app/orchestrator/nodes.py` (lines 262–284) | Extracts JSON `entities` + regex fallback for `name` and `unit`, passed to Layer 3 subgraphs. |
| Rules engine | ✅ Done (100%) | `langgraph_agent/app/orchestrator/nodes.py` (`rules_engine_node`), `app/department_nodes.py` (`department_router`), `app/pipeline.py` (`entry_router`) | Deterministic routing via `Command(goto=...)` and multi-turn `entry_router` bypass for active `maintenance`/`rent_renewal` threads. |
| Human escalation logic | 🟡 Partial (70%) | `app/api/routers/escalations.py`, `database/escalation_repository.py`, `maintenance/nodes/escalation_node.py`, `maintenance/nodes/human_approval_node.py` | LangGraph `interrupt()` and DB escalation table work, but `escalation_node.py` logs `TODO: Live transfer integration needed here` without paging anyone, and `PATCH /api/v1/human-escalations/{id}` returns hardcoded `"unknown"` fields (`escalations.py:74-84`). |

### Layer 3: Core Automated Workflows — **64%**

| Blueprint Item | Status | Evidence / Files | Notes |
| :--- | :---: | :--- | :--- |
| 1. Maintenance Request | 🟡 Partial (70%) | `langgraph_agent/app/core_workflows/maintenance/graph.py` (`build_maintenance_graph`), `nodes/*.py` | 11-step graph built and wired. Missing completion check-in loop, invoice/photo capture, and live emergency transfer. |
| 2. Rent Reminder & Arrears | 🟡 Partial (70%) | `langgraph_agent/app/core_workflows/rent_reminder/` (`graph.py`, `nodes.py`, `notifications.py`, `scheduler.py`) | Daily scan, overdue follow-ups, and manager escalation alerts work; outbound falls back to `MOCKED` without channel keys, and payment confirmation has no payment gateway webhook. |
| 3. Tenant Support & FAQ | ✅ Done (90%) | `langgraph_agent/app/core_workflows/faq/` (`graph.py`, `nodes/*.py`, `mcp_client.py`), `mcp_servers/property_search/server.py` | 8-node RAG + property search subgraph wired; requires `GOOGLE_API_KEY` and `PINECONE_API_KEY` (currently empty in `.env`). |
| 4. Lease / Renewal & Documents | 🟡 Partial (75%) | `langgraph_agent/app/core_workflows/rent_renewal/` (`graph.py`, `nodes/`, `renewal_intent/`, `renewal_reminder/`), `database/document_repository.py` | 14-node graph covers expiry reminders, intent classification, manager actions, and DB document checklist; lacks actual file/PDF upload parsing or e-signature. |
| 5. Owner Reporting & Approvals | ❌ Not started (15%) | `frontend/app/reports/page.tsx`, `langgraph_agent/app/api/routers/dashboard.py` | `reports/page.tsx` has static cards and a disabled `Export Monthly PDF (Coming Soon)` button. No owner-specific approval or monthly statement dispatch exists. |

### Layer 4: Human & System Connections — **36%**

| Blueprint Item | Status | Evidence / Files | Notes |
| :--- | :---: | :--- | :--- |
| Property Manager | ✅ Done (90%) | `frontend/app/` (`overview`, `conversations`, `properties`, `automations`, `agent-activity`), `langgraph_agent/app/server.py` | Live Postgres-backed dashboard for overview, transcripts, properties, and automations. (`integrations/page.tsx` and `settings/page.tsx` are static UIs). |
| Maintenance Coordinator | 🟡 Partial (50%) | `maintenance/nodes/human_approval_node.py`, `frontend/app/conversations/page.tsx` | Handled via Property Manager UI and LangGraph `interrupt()`; no dedicated coordinator role or approval queue UI for paused maintenance interrupts. |
| Owner / Landlord | ❌ Not started (0%) | — | No owner portal, owner DB entity, or outbound owner notifications. |
| Vendor / Technician | 🟡 Partial (40%) | `langgraph_agent/mcp_server.py` (`assign_vendor`, `commit_assignment`), `database/init_db.py` (`vendors` table) | Vendor matching and DB assignment work; no two-way vendor SMS/WhatsApp dispatch or vendor portal. |
| Existing PMS | ❌ Not started (0%) | — | Standalone Neon PostgreSQL schema; no AppFolio/Buildium/Yardi sync. |
| CRM / Google Sheets / Airtable | ❌ Not started (0%) | — | No CRM, Google Sheets, or Airtable connectors. |
| Email / WhatsApp APIs | 🟡 Partial (70%) | `input_channels/whatsapp_server.py`, `email_server.py`, `gmail_service.py`, `renewal_reminder/channels.py` | Code complete; `.env` lacks Email keys and has mismatched WhatsApp Phone ID/token. |

### Layer 5: Outputs & Data/Reporting Loop — **65%**

| Blueprint Item | Status | Evidence / Files | Notes |
| :--- | :---: | :--- | :--- |
| Dashboard / KPIs | ✅ Done (90%) | `frontend/app/overview/page.tsx`, `database/dashboard_repository.py`, `app/api/routers/dashboard.py` | Live KPI queries against Neon Postgres (`/api/v1/dashboard/overview`, `/metrics`). |
| Audit trail / history | ✅ Done (95%) | `database/audit_repository.py`, `mcp_server.py` (`_write_audit_log`), `frontend/app/agent-activity/page.tsx` | Writes `audit_logs`, `ticket_status_log`, `assignment_attempts`, and `conversation_messages` in Postgres. |
| Weekly & monthly summaries | ❌ Not started (10%) | `frontend/app/reports/page.tsx`, `app/jobs/registry.py` | No scheduled weekly/monthly summary job in `JOB_REGISTRY`; PDF export button is disabled (`Coming Soon`). |

---

## 4. Workflow Deep-Dive

1. **Maintenance Request (`app/core_workflows/maintenance/graph.py`):**
   - **Built:** `receptionist_node` → `issue_collection_node` → `priority_detection_node` → `validation_node` (multi-turn slot filling for `permission_to_enter`, `pets_present`, `unit_id`) → `request_builder_node` → `ticket_creation_node` (MCP `create_ticket`) → `vendor_matching_node` (MCP `assign_vendor`) → `human_approval_node` → `vendor_assignment_node` (MCP `commit_assignment`) → `response_generator_node`.
   - **HITL:** `human_approval_node.py:36` calls LangGraph `interrupt(approval_request)` before `vendor_assignment_node` (skipped if `NEEDS_MANUAL_ASSIGNMENT`). Emergency path routes to `escalation_node` (`TODO` stub).
   - **Missing:** Automated completion tracking with tenant/vendor, invoice/photo capture & OCR, and live emergency transfer.

2. **Rent Reminder & Arrears (`app/core_workflows/rent_reminder/graph.py`):**
   - **Built:** `payment_check_node` → `reminder_decision_node` → `reminder_send_node` (`notifications.py` → `dispatch_reminder`) → `followup_tracker_node` → `human_escalation_node` (`alert_service.send_rent_escalation_alert`). Triggered daily via `JOB_REGISTRY["rent_reminder_scan"]`.
   - **HITL:** `human_escalation_node` flags `human_escalated=TRUE` in `tenants` and posts to `TEAM_ALERT_WEBHOOK_URL` (if configured).
   - **Missing:** Live payment gateway webhook (Stripe/ACH) to confirm payments automatically; `channels.py` falls back to `MOCKED` when API keys are unset.

3. **Tenant Support & FAQ (`app/core_workflows/faq/graph.py`):**
   - **Built:** `classify_intent_node` → `rag_retrieve_node` (Pinecone) → `rag_generate_node` (Gemini) / `collect_property_slots_node` → `call_property_mcp_node` (`mcp_servers/property_search/server.py`) → `recommend_generate_node` → `clarify_node` → `compose_response_node`.
   - **HITL:** `confidence_router` sets `escalate=True` on low RAG confidence and routes to `compose_response` for human handoff.
   - **Missing:** Currently unexecutable for RAG without `GOOGLE_API_KEY` and `PINECONE_API_KEY` in `.env`.

4. **Lease / Renewal & Documents (`app/core_workflows/rent_renewal/graph.py`):**
   - **Built:** `lease_check_node` → `renewal_reminder_decision_node` / `intent_classification_node` (`YES`/`NO`/`NEGOTIATION`/`UNCLEAR`) → `manager_notification_node` / `document_check_node` → `document_request_node` → `document_verification_node` → `escalation_detection_node` → `human_escalation_node` → `manager_action_node` → `renewal_tracker_node`.
   - **HITL:** `manager_notification_node` creates a manager review task on `YES`/`NEGOTIATION`; `manager_action_node` processes `APPROVE_CONTINUATION` / `REQUEST_MORE_INFORMATION`.
   - **Missing:** Actual file/PDF attachment upload & parsing pipeline and e-signature integration.

5. **Owner Reporting & Approvals:**
   - **Built:** None as a workflow. Only `dashboard_repository.py` portfolio KPIs and static cards in `frontend/app/reports/page.tsx`.
   - **HITL & Missing:** No owner-facing repair approval loop, no monthly PDF/email statement generator, no scheduled owner summary job.

---

## 5. Data Layer

- **PostgreSQL Tables (`langgraph_agent/init_db.py` + `database/migrations/001`–`012`):**
  - Core: `properties`, `units`, `tenants`, `vendors`, `maintenance_tickets`, `ticket_status_log`, `audit_logs`, `assignment_attempts`.
  - Migrations: Lease expiry & renewal tracking (`001`–`004`), human escalations (`005`–`006`), `users` (`007`), `conversations` & `conversation_messages` (`008`), `automations` (`009`–`010`), property dashboard fields (`011`–`012`), plus LangGraph `AsyncPostgresSaver` checkpoint tables.
- **Repositories (`database/*_repository.py`):** Shared `AsyncConnectionPool` in `database/pool.py` (`min_size=0`, `max_size=5`, `max_idle=120`, `max_lifetime=300` for Neon serverless).
- **MCP Tools (`langgraph_agent/mcp_server.py`):** `lookup_tenant`, `lookup_tenant_by_name`, `lookup_tenant_by_unit`, `lookup_property`, `create_ticket` (idempotent + audit-logged), `assign_vendor` (contracted → area → fallback pool, capacity-checked), `commit_assignment`.
- **Property Search MCP (`mcp_servers/property_search/server.py`):** Exposes property catalog search tools over FastMCP stdio (`database.py` using SQLite `elarion.db` / Postgres—unverified live query path against Neon).
- **External Integrations:** Groq API (LLM), Meta WhatsApp Cloud API, VAPI (Voice), Gmail IMAP/SMTP, Resend (Email), Pinecone + Google Gemini (FAQ RAG), Slack incoming webhook (`TEAM_ALERT_WEBHOOK_URL`).

---

## 6. Test Suite & Verification Results

- **Backend Python Tests:** **FAILED TO RUN (Environment Broken).**
  - Command run: `cd langgraph_agent; elarion_realestate\Scripts\python.exe -m unittest discover -s tests -p "test_*.py" -v`
  - Result: **13 errors / 0 executed** — `ModuleNotFoundError: No module named 'pytest'`.
  - Root `langgraph_agent\.venv\Scripts\python.exe` is broken (points to a missing `hermes-runtime` Python path).
  - Historical test reports exist in `langgraph_agent/test_reports/after_fixes.md`, but **could not be verified live** in the current environment.
- **Frontend TypeScript Check:** **PASSED.**
  - Command run: `cd frontend; npx tsc --noEmit` → Exited with code `0` (zero errors).

---

## 7. Tech Debt & Risks (Ranked by Severity)

1. **[CRITICAL — Security] Plaintext Credentials Committed / Stored in Repo Docs & `.env`:**
   - `docs/GMAIL_CHANNEL_OPERATIONS_GUIDE.md` (lines 4–6, 49–50) contains a plaintext Gmail address (`apiusage92@gmail.com`) and Google App Password (`mrdtthfhlpvkvejj`) in documentation.
   - `langgraph_agent/.env` has `ENABLE_API_AUTH="false"` and `VALIDATE_META_SIGNATURE="false"`, leaving REST and WhatsApp webhook endpoints unauthenticated if exposed publicly.
2. **[HIGH — Broken Runtime / Config] Invalid & Mismatched `.env` Keys + Port Collision:**
   - `GROQ_API_KEY` in `langgraph_agent/.env` returns `401 Invalid API Key` (verified live), forcing `classify_and_extract_node` onto keyword fallback.
   - `WHATSAPP_PHONE_NUMBER_ID` (`1265277109997990`) returns `400 GraphMethodException` against the current `WHATSAPP_ACCESS_TOKEN`.
   - `EMAIL_SERVER_PORT="8002"` in `langgraph_agent/.env` collides with `vapi_server.py` (Port `8002`), whereas `README.md` and `test_email_local.py` expect `8004`.
   - `GMAIL_APP_PASSWORD`, `RESEND_API_KEY`, `GOOGLE_API_KEY`, and `PINECONE_API_KEY` are empty `""`.
3. **[HIGH — Broken Dev/Test Environment] Missing `pytest` & Dead `.venv`:**
   - `langgraph_agent/.venv` is non-functional, `elarion_realestate` lacks `pytest`, and there is no single consolidated `requirements.txt` (noted in `README.md:60`).
4. **[MEDIUM — Stubbed / Mocked Backend Paths]:**
   - `app/api/routers/escalations.py:74-84` returns hardcoded `"unknown"` fields on `PATCH` because `get_escalation_by_id` is not implemented.
   - `app/core_workflows/maintenance/nodes/escalation_node.py:17` has `TODO: Live transfer integration needed here` (no actual notification/paging).
   - `app/core_workflows/rent_renewal/renewal_reminder/channels.py` silently returns `MOCKED` success when channel keys are missing.
   - `frontend/app/integrations/page.tsx` and `frontend/app/settings/page.tsx` display hardcoded static data rather than live backend status.
5. **[LOW — Dead / Empty Files & Confusion]:**
   - `langgraph_agent/main.py/` is a **directory** (containing `__main__.py`, `.env`, empty `dockerfile`, empty `requirment.txt`), not a file.
   - Empty 0-byte files: `docs/architecture.md`, `docs/api_contracts.md`, `mcp_servers/property_search/dockerfile`, `mcp_servers/property_search/property_database.py`, `app/prompts/property_prompts.txt`, `app/toll/property_toll.py`, `app/utils/loggers.py`.
   - Duplicate/stale SQLite DBs & configs: root `.env` (`localhost:5432/realestate`), root `elarion.db`, root `database/schema.sql` (SQLite `AUTOINCREMENT` syntax, inconsistent with Neon Postgres `init_db.py`).

---

## 8. How to Run It Today

### Required Environment Variables (`langgraph_agent/.env`)
- **Required for Core Pipeline & DB:** `DATABASE_URL`, `GROQ_API_KEY` (must be replaced with a valid key), `JWT_SECRET_KEY`.
- **Required for WhatsApp (`8003`):** `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (matching the token's WABA), `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `VALIDATE_META_SIGNATURE`.
- **Required for Gmail (`gmail_server.py`):** `GMAIL_USER`, `GMAIL_APP_PASSWORD` (16-char Google App Password), `GMAIL_POLL_INTERVAL`, `GMAIL_DISPLAY_NAME`.
- **Required for FAQ/RAG:** `GOOGLE_API_KEY`, `PINECONE_API_KEY`, `PINECONE_INDEX_NAME`, `PINECONE_NAMESPACE`.

### Startup Commands (Using the Working `elarion_realestate` Python Env)
1. **Core REST API (Port 8080):**
   ```powershell
   cd d:\realestate_agent\langgraph_agent
   d:\realestate_agent\elarion_realestate\Scripts\python.exe run_server.py
   ```
2. **Input Channels (run in separate terminals as needed):**
   ```powershell
   d:\realestate_agent\elarion_realestate\Scripts\python.exe whatsapp_server.py   # Port 8003
   d:\realestate_agent\elarion_realestate\Scripts\python.exe vapi_server.py       # Port 8002
   d:\realestate_agent\elarion_realestate\Scripts\python.exe gmail_server.py      # IMAP/SMTP loop
   ```
3. **Frontend Dashboard (Port 3000):**
   ```powershell
   cd d:\realestate_agent\frontend
   npm run dev
   ```

---

## 9. Remaining Work (Prioritized Roadmap)

| Priority | Task | Effort |
| :---: | :--- | :---: |
| **1** | **Fix `.env`, Secrets Hygiene & Test Runner:** Rotate/revoke exposed Gmail App Password in docs, add valid `GROQ_API_KEY`, align `WHATSAPP_PHONE_NUMBER_ID`, fix `EMAIL_SERVER_PORT=8004`, consolidate `requirements.txt`, and install `pytest` to run the full suite. | **S** |
| **2** | **Wire Live Escalations & Real Channel Alerts:** Implement `get_escalation_by_id` in `escalation_repository.py`, replace `"unknown"` mock in `escalations.py`, and wire `escalation_node.py` to Slack/SMS/email alerting. | **S** |
| **3** | **Dashboard Approval Queue for Maintenance `interrupt()`:** Expose paused LangGraph `human_approval_node` interrupts in FastAPI and Next.js so managers can approve/reject vendor assignments from the UI (`Command(resume=...)`). | **M** |
| **4** | **Build Workflow 5 (Owner Reporting & Approvals):** Add `owners` table/role, monthly PDF/email statement generator in `app/jobs/`, and wire `frontend/app/reports/page.tsx`. | **L** |
| **5** | **Vendor Two-Way Dispatch & Completion/Invoice Loop:** Send WhatsApp/SMS job offers to vendors, handle inbound vendor replies (`Accept`/`Done`), and capture completion photos/invoices. | **L** |
| **6** | **Public Web Maintenance Form & Payment Webhook:** Add public tenant issue-submission form in `frontend/` and Stripe/payment webhook for automated rent payment confirmation. | **M** |
| **7** | **External PMS / CRM Connectors & Cleanup:** Build AppFolio/Buildium/Google Sheets adapters if required by clients, and remove dead 0-byte files and stale `langgraph_agent/main.py/` directory. | **L** |
