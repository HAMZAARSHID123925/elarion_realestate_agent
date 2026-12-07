# Elarion Building Management Platform — Master Software Design Document

| Attribute | Value |
|---|---|
| Document | `MASTER_SDD.md` |
| Version | 0.2 — Phase 1 decision synchronization |
| Status | Confirmed Phase 1 policies and accepted technical directions; unresolved policy remains pending |
| Product | Elarion Building Management Platform (working product title) |
| Market | Pakistan: occupied apartment buildings, residential high-rises and managed residential properties |
| Development model | Single developer supported by Codex |
| Repository location | `docs/00-master/MASTER_SDD.md` |
| Last updated | 2026-10-27 |

> **Source and change control:** This document derives its initial module concepts from the supplied *Elarion Property Management Platform — Detailed Product Blueprint (V2.0, October 2026)* and the prior dashboard-architecture discussion. A later founder decision **supersedes** the source blueprint: apartment developer sales operations are permanently out of scope. Proposed implementation choices and unresolved requirements are explicitly labeled below. Detailed screen definitions, SQL schema, API contracts and acceptance tests belong in their respective technical and phase specifications.

## 1. Product purpose and boundaries

### 1.1 Purpose
Provide one web-based operating workspace for companies managing **already occupied or ready-for-occupancy residential buildings**. Staff should be able to maintain unit and resident records, collect recurring building charges, handle maintenance and complaints, coordinate staff and vendors, record building expenses, and manage handovers and inventory. An authorized WhatsApp AI layer will streamline routine maintenance intake, assignment, updates and follow-ups, while consequential decisions retain human oversight.

### 1.2 Intended customers
- Residential building management companies managing one or more apartment buildings.
- Building owners or management offices directly operating occupied residential towers.
- Residential societies or mixed-use properties **only to the extent their workflows match occupied-building operations**; commercial-specific processes are not yet specified.

### 1.3 Explicit permanent exclusions
The product **must not** include an apartment developer sales ERP, even as a future phase. Excluded: sales lead pipelines for apartment sales, sale booking files/lists, sale token payments and sale installment plans, developer sale allocations/deallocations, buyer/seller file transfers, merge files and developer sales-performance modules. **Operational occupancy assignment** (which resident lives in which unit), rental leases, resident deposits, monthly service/rent billing where applicable, and collection receipts remain in scope. These are not apartment sale workflows.

### 1.4 Design principles
1. One application and one consistent source of truth for all buildings served by a management company.
2. Role- and property-scoped access; no customer company can read another company's records.
3. A **Unit**, **Person**, **Ownership Relationship**, **Occupancy**, **Lease** and **Invoice** represent distinct concepts.
4. Staff use web dashboards; residents need not install a new mobile application for routine interactions.
5. WhatsApp AI performs only explicitly authorized coordination; financial changes, material charges, emergency response and consequential approvals require designated human control.
6. Preserve change history, financial traceability, and signed agreement snapshots.
7. Build and validate one end-to-end feature at a time rather than generating all UI screens before the backend exists.

## 2. User roles and workspace model

The system uses **one application** with permission-aware dashboards and navigation. The following roles are proposed defaults, not a guarantee that each customer uses the same staffing model.

| Role | Main responsibilities | Primary workspace |
|---|---|---|
| Company Super Admin / Owner | Company configuration, portfolio-wide status, authorized approvals, staffing and access | Executive Dashboard |
| Property / Building Manager | Occupancy, residents, complaints, building charges, handovers, operational exceptions | Property Operations Dashboard |
| Accounts / Collections Staff | Invoices, payment verification, receipts, dues, expenses, permitted financial reports | Finance & Collections Dashboard |
| Maintenance Supervisor | Ticket queue, technician/vendor assignments, escalation and completion oversight | Maintenance Control Dashboard |
| Maintenance Worker / Vendor | Receive assigned jobs, acknowledge, update progress, provide completion evidence | WhatsApp-first worker workflow; optional lightweight task page |
| Auditor / Read-Only | Authorized reports and audit history without write access | Restricted views, not a mandatory separate dashboard |
| Elarion Platform Admin (future operational need if commercialized as SaaS) | Company provisioning, plan/integration status and platform health | Separate internal control plane; no default routine access to resident/finance data |

**Permissions must be enforced server-side and at the database boundary.** Company Admins manage company-wide membership, roles and access. Property Managers may invite or grant property-scoped access only with explicit delegation on that building and within recorded role/permission ceilings. They cannot grant Company Admin/company-wide authority, self-escalate, widen delegation, modify unrelated buildings or provision companies. No public signup; invitation acceptance is bound to the verified recipient and single-use. Exact operations and negative tests are specified in `ROLES_PERMISSIONS.md` and Phase 1.

## 3. Portfolio and record model

### 3.1 Property hierarchy
`Management Company -> Building / Property -> Block / Tower (optional) -> Floor (mandatory) -> Unit`

Confirmed by founder decision DL-P1-003: floors belong directly to a building and may additionally reference a real block in that same building. Units must reference a valid floor. No artificial/default blocks. Company and all parent relationships must agree. DL-P1-013 requires normalized unit numbers unique across the entire building among non-archived units, regardless of block or floor. Preserve display identifiers. Soft archive retains history; identifier reuse is permitted, but restore rejects normalized conflicts and requires active ancestors. Parent archive rejects active descendants rather than silently cascading.

### 3.2 Independent records
- **Unit:** physical apartment or managed premises with location, type, area and separate statuses.
- **Person:** owner, resident, tenant, authorized contact, or other relevant party; may have multiple relationships.
- **Unit ownership relationship:** who is recorded as the owner and for what date range; do not infer legally effective title transfer from a software edit.
- **Occupancy:** who physically occupies the unit and the dates of residence.
- **Lease:** rental contract, where applicable; independent of occupancy and ownership.
- **Bill/invoice:** a specific charge owed by a responsible payer, with period, due date and state.
- **Receipt/payment:** verification, posting and allocation of money against one or more invoices.
- **Maintenance ticket:** reported issue, requester, unit, workflow state, assignment history and evidence.
- **Inventory handover:** dated and eventually signed snapshot of furniture, fittings and their condition.

All relationships must preserve prior history instead of overwriting the old resident or owner.

## 4. Functional modules

### M01 — Company, buildings and unit management
Create and manage companies, properties, towers/blocks, floors, units, unit types and active/archived states. Support authorized imports from structured spreadsheets with duplicate detection and preview. Unit occupancy, sale status (excluded), and maintenance status must not be conflated. Only operational unit status is relevant to this product.

### M02 — Residents, ownership, occupancy and leases
Maintain people/contact records; link unit owners, residents and authorized contacts; record move-in/move-out dates; keep occupancy history. Where rental agreements are managed, track contract dates, rent, security deposit and renewals. An owner may not be the current resident. Store only needed identity details with restricted access.

### M03 — Recurring charges, billing and collections
Configure charge types such as general maintenance, generator, lift, parking, rent where the management company administers rent, and approved one-off charges. Define fixed or area-based rates, payer (owner versus resident), exemptions and effective dates. Generate bills in a controlled monthly cycle, with draft/issued/partially paid/paid/overdue/void states. Record proofs of payment but count money as collected **only after verification**. Generate receipts and track aging/outstanding balances. A single verified payment may pay multiple invoices via explicit allocations. No duplicate billing or payment posting on retries.

### M04 — Maintenance and work orders
Accept issues from authorized web users and, later, WhatsApp. Ticket states: open, assigned, accepted, in progress, resolved, closed or cancelled; transitions need guards and audit history. Capture unit, requester, issue type, priority, description, media, assigned worker, timestamps, service target and resolution evidence. Avoid duplicates and support reassignment, approval gates, escalations and supervisor takeover. Emergency issues require immediate authorized escalation, not autonomous decision-making.

### M05 — Staff and vendor directory
Track workers/vendors by approved service categories, buildings, contact channels, shifts, availability and primary/backup assignment priority. Staff should see only relevant tickets and access instructions. Routing and acknowledgment history must be traceable.

### M06 — WhatsApp AI operations
Receive messages through an officially supported WhatsApp Business integration. Verify resident/unit context, categorize requests, check for open duplicates, create linked tickets where policy allows, propose/execute permitted assignments, send acknowledgements/updates, monitor worker replies and escalate exceptions. Preserve original messages and AI execution events. Never invent confirmed arrival times. Support manual takeover, pause and verified handoffs. Implement supported template, opt-in, webhook verification, replay protection and delivery tracking.

### M07 — Complaints and resident service
Distinguish **non-repair complaints** (noise, safety concerns, cleanliness, neighbour or management disputes) from maintenance work orders. Allow reporting, assigned officer, review, evidence, status tracking and resolution notes; sensitive disputes are reviewed by humans.

### M08 — Furnishing and asset handovers
For furnished, partially furnished or unfurnished units, maintain item catalog and dated handover item assignments. For each item: description, quantity, asset code where useful, room, condition, photographs and optional replacement reference value. Generate a versioned agreement PDF, obtain required signatures and lock the signed snapshot. Checkout compares starting and ending conditions and produces a report; any deductions require an approved decision and applicable agreement rules.

### M09 — Parking and building assets
Track parking slots, availability, resident/unit/vehicle assignments, blocks and optional recurring slot fees. Other shared building equipment/maintenance assets may be tracked when operationally justified. Detailed asset management beyond the reference blueprint is not yet specified.

### M10 — Expenses and accounting
Record expenses by category, building, payee, date, status, method and evidence, with approval and payment as distinct events. Maintain reliable financial references and reconciliation. Full double-entry accounting (chart of accounts, journals, trial balance, balance sheet) is a later **scope decision** within building operations, not something Codex should assume is mandatory for the first pilot. If implemented, posted journals are balanced and corrected by reversal, not silent edits.

### M11 — Reports, notifications and audit
Role-scoped reports: occupancy/vacancy, collections and aging, generated bills, active leases, parking allocation, maintenance performance, complaints and operational expenses. Support authorized PDF/Excel exports, data freshness indicators and append-only activity logs. Notify staff of action items, approvals and escalations.

## 5. Dashboard specifications — summary

| Dashboard | Audience | Core KPIs | Work queues/actions |
|---|---|---|---|
| Executive | Company owner/admin | Buildings, units, occupancy, due/collected/overdue, open/overdue tickets, exceptions | Approvals, cross-building comparison, audits and reports |
| Property Operations | Building manager | Occupied/vacant units, move-ins/outs, unpaid monthly charges, complaints, handovers | Register residents, update occupancy, review complaints and handovers |
| Finance & Collections | Accounts/collections | Issued/verified/overdue totals, pending verification, expense approvals | Verify receipts, issue bills, allocate payments, review financial records |
| Maintenance Control | Supervisor | New/assigned/in-progress/overdue tickets, worker response, AI escalations | Assign/reassign, approve/override, take over conversations, verify closure |
| Worker task view (optional) | Assigned worker/vendor | My assigned/accepted/completed jobs | Acknowledge, update, attach evidence; WhatsApp can be the primary interface |

The dashboard counts are **views, not separate applications or databases**. Property selector scope derives from the signed-in user's assigned properties. Each KPI must drill into an appropriately filtered record list; missing data and zero values should not be confused.

## 6. Primary end-to-end workflows

### WF01 — Building setup
Authorized admin -> create building -> optionally create real blocks -> create mandatory floors -> register building-unique units -> assign manager -> dashboard shows authorized active counts. A separate delegated-manager scenario demonstrates restricted property invitations without privilege escalation.

### WF02 — Move-in / occupancy
Find unit -> verify permitted occupancy and person -> create dated occupancy -> record owner/resident/payer relationship -> verify WhatsApp contact and consent -> optionally create lease and signed inventory handover -> recompute status and dashboard.

### WF03 — Monthly collection
Configure charge policy -> preview charge generation -> authorized issue -> deliver bill/notice -> record payment evidence -> verify collection -> allocate receipt -> recalculate balances/aging -> dashboard/report update.

### WF04 — Maintenance
Resident/staff reports issue -> verify person and unit -> classify and check duplicates -> create ticket -> match available authorized worker -> send assignment -> record acknowledgment -> updates/escalations -> completion evidence -> confirmation per policy -> closure.

### WF05 — Move-out
Initiate checkout -> inspect and compare signed inventory -> flag disputed damage for review -> process applicable lease/deposit/charge decisions with authorization -> end occupancy -> recompute unit availability -> preserve history.

### WF06 — Expense handling
Create expense with evidence -> authorized approval -> record actual payment -> update building cost reports and ledger when enabled -> audit all changes.

### WF07 — Non-repair complaint
Receive complaint -> classify separately from repair request -> assign responsible management officer -> investigate -> document resolution -> close and report.

## 7. Common business rules and safeguards

1. All company-owned records are scoped by `company_id` and accessed only through verified membership and property permissions.
2. Ownership, occupancy, leases, payments and signed agreements retain history.
3. A unit cannot have conflicting active exclusive occupancies/leases when local property policy prohibits them; enforce in database/service layer, not only UI.
4. Charge-generation retries must not generate duplicate bills for the same defined charge/period/unit.
5. Uploaded payment proof is not the same as received and verified funds.
6. Posted receipts/accounting records are not edited silently; use approved reversal/adjustment rules.
7. Sensitive operations have actor/time/context in audit events; authorization must be checked on the server.
8. Staff/vendor assignments respect approved buildings, skills and active availability.
9. WhatsApp events are verified and processed idempotently; AI classification is separate from deterministic authorization.
10. Emergency, ownership/legal, large spending, deposits/deductions and disputes are controlled by human-approved policies.
11. Private documents (identity records, leases, signed agreements, photos) require protected storage and time-limited authorized access.
12. PDFs and exports honor the user's property and role permissions.

## 8. Technical direction — Phase 1 accepted; later choices pending

**Founder revision, 2026-10-27 (DL-P1-019):** Neon replaces Supabase PostgreSQL only. Docker and local Supabase are removed. Authentication and private storage remain pending separate decisions (DL-P1-020/021). Company isolation, server guards, scoped permissions, PostgreSQL RLS and atomic audit remain required. Drizzle ORM/Kit with the Node PostgreSQL driver is the proposed maintainable data layer; trusted identity propagation is gated by DL-P1-022 and SYSTEM_ARCHITECTURE section 4. Dedicated disposable remote development targets require verification and explicit approval before the first schema write.

- **Codebase:** one GitHub repository, Next.js + TypeScript full-stack web application.
- **UI:** Tailwind CSS and reusable components (shadcn/ui is a candidate).
- **Data:** managed PostgreSQL via Neon.
- **Identity/storage:** authentication provider and private storage provider pending (DL-P1-020/021).
- **Server-side behavior:** server-only application modules and APIs; transactional database functions/services for financial and concurrency-sensitive actions.
- **Hosting:** Vercel is the initial candidate for the web application.
- **Long-running processing:** separate durable asynchronous job mechanism for WhatsApp, retries, alerts and AI orchestration; provider selected in System Architecture SDD.
- **Development:** Codex-assisted implementation with Git branches/commits, migration review, automated tests and human acceptance.

Phase 1 uses a multi-company-safe shared schema and one pilot company, authenticated RLS-constrained data access plus server guards, bounded privileged provisioning and transactional domain operations with atomic audit. No new service is required. Queue/provider choices remain later-phase decisions; regions, costs and recovery/retention targets remain pending, not local-development prerequisites where unrelated. Framework/test versions must be verified and pinned during setup.

## 9. Security, privacy, quality and operational requirements

- Company isolation, property assignment, least-privilege roles and server-side permission checks.
- Secure session handling and access revocation.
- Private object storage; avoid exposing CNIC or complete resident details unnecessarily.
- Audit events on money movement, role changes, occupancy changes, approvals and maintenance overrides.
- Database migrations under version control; development/staging/production separation.
- Backups, recovery procedure and restore testing before handling live customer data.
- Error logging and alerts without logging credentials or sensitive message contents unnecessarily.
- Testing layers: unit tests for calculations/guards; integration tests for DB authorization and transactions; E2E tests for critical user journeys.
- Responsive operation on desktop and mobile; clear loading, error, empty and permission-denied states.
- No production access or real customer data in test seeds by default.

Targets for uptime, retention periods, legal templates, performance and recovery objectives are **open decisions**, not assumed requirements.

## 10. Development phases and boundaries

| Phase | Objective | Minimum exit demonstration |
|---|---|---|
| P1 Foundation | Repository, auth, tenancy, companies/buildings/units, shared application shell, permissions | Admin registers building/floors/units; unassigned user denied access |
| P2 Residents & Occupancy | People, owners, residents, occupancy/move-in, property/executive overview | Manager registers resident and sees correct permitted occupancy state |
| P3 Billing & Collections | Charges, invoices, verification, receipts, overdue reporting | Monthly charge generated once; verified collection updates balance correctly |
| P4 Maintenance & Workforce | Tickets, workers/vendors, assignments, status and supervisor dashboard | Ticket progresses through traceable worker assignment and closure |
| P5 WhatsApp AI | Official messaging, identity checks, routing, escalations and audit | Verified request reaches ticket and worker; unsafe/unknown cases escalate |
| P6 Building Operations Extensions | Furnished inventory, checkout, complaints, parking, leases, expenses and approved finance scope | Selected feature workflows pass end-to-end tests |
| P7 Hardening & Pilot | Cross-module integration, security, reconciliation, backups and user acceptance | Pilot acceptance checklist completed with evidence |

These are **implementation phases**, not a promise to ship the entire scope at once. P6 must be broken into small independently tested features. Testing and security start with P1 rather than waiting until P7.

## 11. Acceptance approach

Each phase specification must define: actors, screens, required fields, state transitions, business-rule tables, database constraints, permissions, API contracts, error scenarios, unit/integration/E2E tests and objective completion criteria.

System-level scenarios include:
- Manager cannot see another company's residents through URL, API, export or file link.
- Moving a tenant out retains history and updates vacancy correctly.
- Re-running a monthly charge job does not duplicate bills.
- Unverified proof does not increase collected amounts.
- Two conflicting updates cannot create invalid simultaneous occupancy.
- Duplicate WhatsApp event does not dispatch twice.
- No worker acknowledgment triggers authorized fallback or escalation.
- Inventory checkout cannot mutate the original signed snapshot.
- An unauthorized role cannot approve payments, deductions or restricted changes.

## 12. Open founder/product decisions — resolve before affected phase

| ID | Question | Resolve by |
|---|---|---|
| D01 | Pilot identity, number of units and current workflow remain pending; synthetic fixtures may support local development | Before pilot acceptance |
| D02 | Confirmed: one pilot company initially, multi-company-safe SaaS with server/database isolation (DL-P1-001) | Confirmed 2026-10-27 |
| D03 | What are mandatory person fields and permitted identity/CNIC storage rules? | P2 |
| D04 | Can one unit have multiple concurrent occupants, and how should family members be recorded? | P2 |
| D05 | Which bills are mandatory at launch, who owes them, and how are late fees handled? | P3 |
| D06 | Which methods require manual bank/cash verification? Are refunds/credits required? | P3 |
| D07 | What working hours, SLAs, emergency handoff and assignment priority apply per building? | P4 |
| D08 | Which WhatsApp numbers, languages, consent rules and message templates are required? | P5 |
| D09 | Who signs handover and who decides reasonable wear, deposits and damage deductions? | P6 |
| D10 | Is full double-entry accounting required for initial pilot, or operational finance first? | P3/P6 |
| D11 | Is an in-app technician workspace necessary or is WhatsApp-only sufficient? | P4 |
| D12 | What retention, backup/recovery, deployment location and service expectations apply? | P1/P7 |

Unresolved items must be recorded in `docs/02-management/DECISION_LOG.md`; Codex must not silently decide commercial/legal rules.

## 13. Supporting documents and source hierarchy

- `docs/00-master/MASTER_SDD.md` — this product-wide scope and requirements baseline.
- `docs/00-master/SYSTEM_ARCHITECTURE.md` — technology boundaries, security architecture, asynchronous processing.
- `docs/00-master/DATABASE_ERD.md` — tables, foreign keys, constraints and data lifecycle.
- `docs/00-master/ROLES_PERMISSIONS.md` — matrix for read/create/edit/approve/export by role/property.
- `docs/00-master/DESIGN_SYSTEM.md` — dashboard shell, component rules, navigation and visual standards.
- `docs/01-phases/PHASE_01_FOUNDATION.md` through `PHASE_07_QA_DEPLOYMENT.md` — implementation-ready phase requirements.
- `docs/02-management/DECISION_LOG.md` — confirmed and open decisions.
- `docs/02-management/DEVELOPMENT_TRACKER.md` — implementation status and evidence.
- `AGENTS.md` — coding-agent operating instructions.

**Precedence:** Latest explicit founder instruction > approved decision-log entries (technical approval only within their stated bounds) > Master SDD > approved bounded phase specification > specialized technical specification > historical blueprint examples. Pending proposals have no override authority. Approval of documentation or local technical directions does not approve unresolved business subitems or production operations. Stop only affected work when a conflict or missing policy affects correctness.

## 14. First implementation milestone

Once the Master SDD and foundation documents are reviewed, build only this vertical slice:

**Authorized admin login → Create building → Optionally create real blocks → Create mandatory floors → Register building-unique units → Assign property manager → Display authorized active unit counts → Verify cross-company/unassigned-property denial and restricted delegated invitations.**

No apartment-sale pages, booking-file entities, sales dashboards or sales migrations should be generated.

---

**Review status:** Phase 1 policy synchronization references DL-P1-001/003/004/007/008/013/016 (APPROVED) and accepted technical directions in `docs/02-management/DECISION_LOG.md`. Approval is bounded to recorded choices; other business details and later modules remain pending. Specifications describe intended behavior, not implemented functionality. No code, migration, deployment or infrastructure has been executed by this documentation update.
