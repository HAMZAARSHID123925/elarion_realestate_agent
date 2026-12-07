# Elarion Building Management Platform — System Architecture

| Attribute | Value |
|---|---|
| Document | `SYSTEM_ARCHITECTURE.md` |
| Version | 0.2 — Phase 1 synchronized architecture |
| Status | Accepted technical directions; pending business subitems remain explicit in Decision Log |
| Product scope | **Occupied-building management only**; apartment developer sales ERP permanently excluded |
| Development model | One developer using Codex; one repository; modular monolith |
| Repository path | `docs/00-master/SYSTEM_ARCHITECTURE.md` |
| Updated | 2026-10-27 |

> **Reference hierarchy.** Read `docs/00-master/MASTER_SDD.md` first. The earlier 15-page property blueprint informs operating workflows but its developer-sales features are overridden by the founder's final scope decision. This document proposes the technical implementation approach; it does **not** claim that any implementation already exists. Pending business decisions belong in `docs/02-management/DECISION_LOG.md`.

## 1. Goals and non-goals

### Goals
- Deliver a **single Next.js TypeScript application** with a responsive web UI and server-only business modules.
- Support multiple isolated customer companies in one installation, with one company onboarded for the initial pilot. Use two synthetic companies for isolation tests.
- Use a relational source of truth for units, people, occupancy, recurring charges, verified receipts, maintenance, workforce, handover, expenses and audit history.
- Keep financial, permission-sensitive and concurrency-sensitive actions inside controlled server-side/database transactions.
- Add WhatsApp AI as an **authorized workflow layer**, not as an unrestricted database-writing chatbot.
- Keep the initial deployment, local setup, reviews and operational burden manageable for a single developer.

### Non-goals
- Apartment developer sales, booking files, sale installment plans, sales allocation, file transfers, file merges or sales CRM.
- A separate NestJS API, microservices or separate worker portal as mandatory Phase 1 components.
- Resident mobile app at launch; residents can communicate via supported channels.
- AI-driven automatic emergency decisions, unapproved charges or legal ownership changes.

## 2. Proposed technology and responsibilities

| Layer | Initial choice | Role / limit |
|---|---|---|
| Web + server | Next.js App Router + TypeScript | UI, server actions/route handlers, request validation, authorization boundary |
| Design system | Tailwind CSS + shadcn/ui-style reusable primitives | Consistent pages, forms, tables, dashboards and responsive layouts |
| Data | Neon PostgreSQL | Relational business source of truth; constraints and transactions |
| Authentication | Auth provider PENDING | Identity/session; membership and permissions still implemented by our application |
| Files | Private object storage PENDING | Lease PDFs, receipt evidence, CNIC material (only if required), handover media |
| Hosting | Vercel (candidate) | Web deployment; do not rely on request lifetime for durable background execution |
| Async jobs | **Provider undecided**: managed durable jobs or worker with backed queue | WhatsApp message processing, timeouts, retries, billing/reminder batches |
| Messaging | Official WhatsApp Business Platform-compatible API/provider | Webhook ingress, outbound templates, consent, delivery events |
| AI | Model API behind server-only orchestration | Intent extraction/structured suggestions; deterministic allowlisted actions |
| Source control | Private GitHub repo | Reviews, branches, releases, history |
| Testing | Unit + database integration + browser E2E | Business rules, access isolation and user journeys |

**Pin versions** in the implementation repository after compatibility checks. Do not use floating dependency versions or infer that any provider feature/plan is currently enabled.

## 3. Logical architecture

```mermaid
flowchart TD
  User[Staff browser] --> Web[Next.js pages and components]
  Web --> Server[Server actions / route handlers]
  Server --> Guard[Session + company + property + action checks]
  Guard --> Domain[Server-only domain services]
  Domain --> DB[(PostgreSQL / Neon)]
  Domain --> Storage[Private object storage PENDING]
  External[WhatsApp Business Webhooks] --> Ingress[Verified webhook ingress]
  Ingress --> Jobs[Durable jobs, replay protection]
  Jobs --> Agent[AI classification + policy engine]
  Agent --> Domain
  Jobs --> Outbound[Authorized WhatsApp outbound]
  Domain --> Audit[Append-only audit events in DB]
```

**Main rule:** Browser submits intentions; the server verifies scope and privileges; the domain layer enforces rules; the database applies transactional constraints. Never let browser code use privileged database credentials.

## 4. Customer and property isolation

### Neon revision — 2026-10-27 (DL-P1-019–022)

Founder-approved database: Neon PostgreSQL; Docker/local Supabase removed. Drizzle ORM + Drizzle Kit, using `pg` in the Next.js Node runtime, is the recommended implementation baseline. Interactive transactions use one checked-out connection. `DATABASE_URL` is pooled application access; `DATABASE_URL_DIRECT` is a separately privileged direct migration connection. TLS must verify the server certificate. No database URL reaches a browser. Migration generation is offline; no schema apply/reset is authorized until a dedicated disposable target is verified and the first remote write explicitly approved.

Authentication and storage are PENDING, not replaced automatically by Neon. Recommend evaluating a managed OIDC provider for verified identity/invite-only access (including Neon Auth as a candidate); Auth.js with a selected OIDC provider is an alternative with more session/invitation ownership. Supabase Auth could remain only by a separate explicit decision. Recommend private S3-compatible storage later; retaining Supabase Storage is an alternative requiring separate provider authorization. Neither is provisioned here. See DL-P1-020/021.

**Proposed trusted identity bridge — implementation/review gate:** after provider signature/issuer/audience/expiry/session verification, map external `(issuer, subject)` to an internal immutable profile UUID. The server resolves selected company from current membership; submitted company/property IDs are untrusted selectors, never authority. Mint a short-lived, purpose-bound signed DB context containing actor UUID, verified issuer/subject mapping reference, selected company, expiry and nonce. PostgreSQL must verify its signature/expiry/purpose using a protected verification mechanism before returning actor identity to policies. Exact cryptographic mechanism, key provisioning/rotation and replay binding remain DL-P1-022 review gates; one candidate is an HMAC envelope verified with pgcrypto using a key inaccessible to the application DB role. No unsigned actor/company GUC is trusted.

Within a single transaction, bind that envelope transaction-locally and execute all Drizzle queries/functions on that same transaction handle. The DB verifier and RLS independently resolve active membership, scoped permissions, current property/delegation and ancestor state; signed company selection alone grants nothing. Policies fail closed for missing/invalid context. Never use session-level SET on pooled connections or a global mutable user context. Commit/rollback clears transaction context. No queries run outside the bound transaction once business access exists. Application DB credentials alone must be unable to forge another actor, read protected signing keys, SET ROLE to owner/migrator, or bypass RLS.

Runtime role is non-owner, NOSUPERUSER/NOBYPASSRLS, with no schema/role-management or privileged-role membership. Business tables require ENABLE and FORCE ROW LEVEL SECURITY; migration ownership is separate. Narrow security-definer helpers have fixed safe search paths, least grants and fresh checks; no ordinary-role arbitrary audit/grant writes. Direct SQL callers get the same denial as application callers without valid verified context. Signing-service compromise remains a trusted-server compromise risk; this is not protection from the trusted identity issuer itself. SQL injection must not obtain signing material through DB privileges.

Required P1-T03 tests: forged/expired envelope, modified actor/company, raw SET/set_config spoofing, anonymous and cross-company access, wrong property, role bypass, pooled connection reuse after rollback, revocation between requests, and audit rollback. Authenticated API identity propagation tests follow the selected Auth provider. Until reviewed verifier/policies exist, the infrastructure factory is unused by routes and no business data access is enabled. This section supersedes earlier Supabase identity/privileged-access wording, preserving mandatory server guards + PostgreSQL RLS objectives.

### Hierarchy
`Management Company -> Building/Property -> Block/Tower (optional) -> Floor (mandatory) -> Unit`

Floors always reference their building and may reference a real block in that building. Units require a valid floor. No artificial/default blocks. Retain property/properties as code/table vocabulary for buildings. Composite constraints enforce company/building/block/floor agreement; normalized active unit numbers are unique building-wide, including across blocks and floors. Units may derive block from their floor rather than duplicating a nullable block key.

### Identity and authorization model
- A provider-neutral issuer/subject mapping identifies the authenticated person; do not assume auth.users exists; application-level user profile/membership records define company membership.
- Role grants explicitly bind an active company membership and role to company scope or one property. Company and property scope are not independent permission unions; effective-dated grants are the access source of truth and property_access is a derived projection.
- Company Admins manage company-wide memberships, roles and access. A Property Manager requires `property.access.delegate` on the target building plus an active delegation ceiling before inviting or granting access there. All target permissions must be within both that ceiling and the manager's own current property permissions. No Company Admin/company-wide grant, self-escalation, delegation widening, unrelated-building grant or company provisioning is allowed. Delegation is issued/revoked only by authorized Company Admins; it is not itself delegable. Check every grant and invitation again at acceptance.
- The same human can have more than one role; resolve permissions within the exact grant scope. Multi-company staff eligibility and detailed role defaults remain pending; no multi-company membership is created merely because the schema supports it.
- Every company-owned record stores `company_id` directly or has a provably constrained relation to one, with server-side consistency checks.
- Ordinary server reads use authenticated user database context and RLS. Server-only APIs must perform authorization **even where RLS exists**. Direct database APIs and transaction functions must enforce the same action and scope rules; no browser/service gateway may bypass domain invariants.
- Privileged service access bypassing RLS must be strictly server-side and scoped to an explicit validated company/property; avoid blanket privileged queries as normal app access.
- Protected downloads and exports must recheck permissions; sensitive downloads use authenticated delivery without exposed reusable storage URLs (section 9).
- Platform staff are not automatically authorized to inspect resident records or money movements.

**Acceptance checks:** a manager from company A cannot fetch company B's unit by list, guessed ID, deep link, exported report or object-storage path; removal of access prevents new reads and writes.

No public signup. Restricted verified/idempotent provisioning activates only the intended first admin. Invitations persist scoped intent, bind the verified recipient, expire, and are consumed once with grants and audit. Auth-provider side effects are retryable external steps, not part of a fictitious cross-system transaction. Operator/recovery identity and detailed login method/expiry/rate-limit settings remain pending or subject to technical verification before the affected flow. No routine platform support access.

## 5. Backend modules (one application, not ten deployed services)

| Module (`src/server/`) | Owns | Integration boundaries |
|---|---|---|
| `auth/` | Authentication context, membership, permissions | Used by every protected handler |
| `companies/` | Management companies, settings, property assignments | Tenant boundaries and configuration |
| `properties/` | Buildings, towers, floors, units, unit statuses | Units referenced by all operational modules |
| `residents/` | People, owners, resident contacts, occupancy, leases | Owner != resident; history preserved |
| `billing/` | Charge rules, invoice generation, allocations, receipt verification | Payment states and idempotent generation |
| `maintenance/` | Tickets, work orders, technician assignments, escalations | AI may submit permitted intents, not bypass rules |
| `vendors/` | Worker profiles, vendors, skills, shifts | Maintenance routing candidates |
| `inventory/` | Furnishings, handover signed snapshots, checkout comparisons | Immutable signed records and amendments |
| `operations/` | Non-repair complaints, parking, move-in/move-out workflows | Occupancy / billing linkages |
| `finance/` | Expenses and, if approved, journal/ledger capabilities | Verified receipts and controlled posting |
| `ai/` | Conversation ingestion, classification, tool allowlist, outbound messages | Async jobs, domain services, audit |
| `reports/` | Aggregations, authorized exports and dashboards | Read-only views over canonical records |

Module count is organizational, not a requirement to deploy multiple APIs. Keep modules cohesive; do not create a general-purpose service per database table.

## 6. Data modeling constraints (see DATABASE_ERD.md)

**Distinct core records:** `company`, `property`, `tower`, `floor`, `unit`, `person`, `unit_ownership`, `occupancy`, `lease`, `charge_rule`, `invoice`, `payment`, `payment_allocation`, `maintenance_ticket`, `ticket_assignment`, `worker`, `handover`, `handover_item`, `expense`, `audit_event`.

- An apartment's **ownership**, **current occupancy**, **payer responsibility** and **lease** may differ.
- Do not overwrite historic relationships when a resident moves out. Use validity timestamps and carefully defined active-state constraints.
- Prefer UUID identifiers; use readable ticket/invoice numbers as separate unique business identifiers scoped to a company.
- Use foreign keys, check constraints and unique indexes; avoid implementing critical exclusivity only in frontend validation.
- Do not hard-delete referenced financial events, signed documents or audit entries; use status transitions, approvals and reversal where required.
- Financial amounts must use exact database decimal/numeric types, not floating-point currency calculations.
- Apply company/property scoping to reporting queries and derived data as well as transactional tables.

`DATABASE_ERD.md` specifies the logical fields, indexes, FKs, ownership and tenancy constraints. Do not treat the record list above as migration-ready SQL.

## 7. Request flows and transactional boundaries

### 7.1 Read example: property overview
1. User selects one permitted building.
2. Server validates session, membership, property scope and `dashboard.property.read` (or `dashboard.executive.read` for executive scope), intersected with underlying record-read permission.
3. In P1 query distinct active buildings and non-archived units under active ancestors in authorized scope only. Later module KPIs require their own phase approval and source data; do not return occupancy, overdue bills or tickets in P1.
4. UI renders loading/error/empty states and freshness indicator; zero is not confused with missing data.

### 7.2 Write example: register occupancy
1. Validate submitted person/unit/date data with a server-side schema.
2. Check permission for the selected company and property.
3. Begin transaction; check unit belongs to selected company and enforce applicable exclusive-occupancy constraints.
4. Create occupancy relationship and audit event together; commit atomically.
5. Invalidate relevant read models; do not silently modify recorded ownership or signed leases.

### 7.3 Write example: verify payment
1. Accounts user opens a submitted payment proof; server verifies access and approval authority.
2. Check reference uniqueness, target invoices, company and balance rules.
3. In **one atomic database transaction**, transition verification, create receipt/payment allocations, and, where enabled, create balanced journal records.
4. Persist audit/reference identifiers; refresh balances derived from committed records.
5. On error, roll back all related writes. On retry, the same idempotency key must not post again.

**Implementation note:** Do not implement multi-table posting as independent database calls. Phase 1 uses narrowly granted PostgreSQL transaction functions for consequential mutation plus audit, invoked by shared server-only services. Prefer invoker security where sufficient; any definer function requires explicit caller/action/company/property checks, fixed safe search path and least execution grants. Final financial workflow/recognition policy remains a Phase 3 decision. For P1 use expected-version checks for edits, unique retry references for provisioning/invitations/grants, database uniqueness for units and locks for archive/restore and grant/revocation races.

### 7.4 Monthly billing
- Generate from versioned/effective-dated charge rules.
- Preview before approval, then batch issue with safe retry behavior.
- Enforce a unique logical invoice key (such as company + unit + charge rule + billing period + version/sequence as policy requires).
- Maintain payer responsibility and exemptions; do not silently create late fees.

### 7.5 Phase 1 lifecycle, delegation and audit

- Server actions handle staff mutations; route handlers serve Auth callbacks and later external interfaces. Both call shared server-only domain services and authoritative validation.
- Every consequential mutation writes its audit event in the same database transaction. Failure to audit rolls back the mutation. The actor is authenticated, never accepted from client JSON.
- Grants carry effective/revoked dates. Recheck active membership/grants for each protected request and inside writes; no long-lived authorization cache. Serialize conflicting revocations and sensitive writes so later operations observe revocation.
- Soft archive preserves UUID/history and records actor/reason/time. Reject parent archive while active descendants exist; do not cascade. Restore requires active ancestors and free normalized identifiers; identifier reuse after archive is allowed. Future operational-reference restrictions require the corresponding module's policy before that module ships.
- Delegation checks cover membership target, property, role permissions, inviter's current authority and explicit ceiling. Manager invitations cannot reactivate a suspended company membership or alter company-wide privileges; an existing suspended user requires Company Admin review. Existing active users receive only the permitted property grant. No target user can be the delegating actor.
- P1 profile responses are self-profile or minimal authorized company-team projections. Protect underlying fields with database privileges/policies, not only UI omission. Audit audiences/retention and resident-sensitive data purposes remain pending; unsupported reads deny.

## 8. Asynchronous processing and WhatsApp AI

A web request or Vercel function must not act as a long-running background worker. Once durable job tooling is selected, use this processing pattern:

1. **Ingress:** Verify provider request signature and required metadata before accepting a webhook.
2. **Deduplicate:** Store provider message/event identifier with unique constraint; acknowledge safely.
3. **Enqueue:** Create durable job for processing with retries and dead-letter/failure visibility.
4. **Identity check:** Associate sender with verified company, property and resident/unit; if ambiguous, ask for minimal verification instead of leaking details.
5. **AI interpretation:** Extract issue category, description, urgency and confidence as structured data; preserve original evidence.
6. **Rules engine:** Evaluate duplicate incident detection, emergency routing, property-specific policies and worker availability.
7. **Authorized action:** Call restricted domain service to create ticket or assign worker; never let model generate arbitrary SQL or unrestricted tool calls.
8. **Communicate:** Send permitted WhatsApp acknowledgement, worker task or resident update; track delivery and response.
9. **Escalate:** No technician acknowledgement, uncertain identity, unsafe case or disputed resolution moves to authorized human queue.
10. **Audit:** Record event ID, permitted action, actor/agent, timestamps, retries and outcomes without unnecessarily logging sensitive conversation text.

**Important controls:** no fabricated ETA; approved message templates and consent rules; manual pause/takeover; replay protection; emergency instructions reviewed by the operating company; separate sandbox/test and production channels.

**Pending architecture decision:** Queue/provider, messaging vendor/API deployment, status polling vs scheduled jobs, approved data retention and budget must be chosen before Phase 5. Do not introduce Redis/BullMQ solely because the original blueprint mentioned background jobs.

## 9. Documents and file generation

Attachments, upload UI and document tables are deferred from Phase 1. The requirements below apply when the relevant later workflow is approved. For sensitive downloads use an authenticated server endpoint that freshly authorizes each download/preview/range request and does not expose reusable storage bearer URLs; prevent public/shared caching. A copied endpoint without authorization must deny. Authorization cannot retract bytes already delivered. Link document metadata to its tenant-consistent property/business entity. File categories, retention and handling policy remain pending before collection.

- Store signed handover PDFs, leases, receipt evidence and inspection images in private, company-separated storage paths.
- PDFs are generated on the server using approved templates and unique reference identifiers.
- Signed handover snapshots must be versioned/immutable; later corrections are separate amendments.
- Enforce content-type/size checks, approved malware handling policy and freshly authorized sensitive download delivery. Any internal signed storage retrieval must remain server-internal.
- Use retention/deletion policies that reflect client contracts and applicable law; exact retention is an open decision.

## 10. Frontend navigation and dashboards

Use one shared application shell: sidebar, permitted property selector, notifications, search and audit access subject to permissions.

| Primary view | Owner | Primary KPI/actions |
|---|---|---|
| Executive Overview | Company Admin | Occupancy, collections, outstanding balances, maintenance, exceptions, approvals |
| Property Operations | Building Manager | Units, residents, move-ins/out, complaints, parking, handovers |
| Finance & Collections | Authorized Accounts | Issued/paid/overdue invoices, verification queue, expenses and reports |
| Maintenance Control | Supervisor | Incoming/overdue tickets, worker assignment, escalations and status |
| Worker workflow | Assigned Worker | WhatsApp-first acknowledgements and job evidence; optional minimal task page |
| Platform control (later, if SaaS) | Elarion staff | Provisioning and service health, without automatic customer-data access |

Dashboards share data; they are **not independent databases, codebases or customer-facing apps**. KPI definitions need an explicit formula and permissions test before implementation.

## 11. File and source-code organization

```text
elarion-building-management/
├── docs/
│   ├── 00-master/
│   │   ├── MASTER_SDD.md
│   │   ├── SYSTEM_ARCHITECTURE.md        # this file
│   │   ├── DATABASE_ERD.md
│   │   ├── ROLES_PERMISSIONS.md
│   │   └── DESIGN_SYSTEM.md
│   ├── 01-phases/
│   │   ├── PHASE_01_FOUNDATION.md
│   │   └── ... (P2–P7)
│   └── 02-management/
│       ├── DECISION_LOG.md
│       └── DEVELOPMENT_TRACKER.md
├── src/
│   ├── app/                         # Next.js routes and API/webhook handlers
│   ├── components/                  # UI primitives and feature components
│   ├── server/                      # server-only business modules
│   ├── lib/                         # clients and shared utilities
│   └── types/                       # shared types
├── db/migrations/             # reviewed SQL migrations and RLS policies
├── tests/                           # unit, integration and E2E tests
├── public/
├── AGENTS.md                        # Codex instructions
├── README.md
└── .env.example                     # variable names only, never real credentials
```

Do not create empty implementation modules merely to fill this structure. Codex should add a directory when its first working feature requires it.

## 12. Security and privacy baseline

- No secrets in git or `NEXT_PUBLIC_*` values; use deployment-specific secret management.
- Authenticate requests, then authorize `action + company + property + object` on server.
- Enforce RLS and test it with normal, cross-company and revoked accounts.
- Protect all PII including CNIC (only collect if justified), financial data and resident contact details.
- Use TLS, private buckets, freshly authorized sensitive delivery, rate limits for exposed endpoints, and atomic audit logging of privileged changes. Any storage bearer retrieval remains internal to the server.
- Disable public anonymous access to business tables and private file storage.
- Validate and sanitize untrusted uploads and external webhook payloads.
- Separate dev/staging/prod Neon databases/branches or environments; avoid copying real customer data into tests.
- Establish backup and **restore verification**, incident owner and access-revocation procedure before a real pilot.
- Apply reviewed human approval to consequential charges, reimbursements, ownership/legal updates and emergency actions.

Pending production decisions (region, residency, budget, RPO/RTO and retention) gate affected live-data operations, not unrelated local synthetic-data work. Separate dev/staging/prod configuration is accepted; do not deploy, buy plans or provision external infrastructure without explicit approval.

## 13. Environments, CI and deployment

| Environment | Use | Data |
|---|---|---|
| Local | Solo development, automated tests | Fake/sample data |
| Staging | Preview deployments, integration/acceptance tests | Synthetic or specifically approved sanitized data |
| Production | Approved live pilot after acceptance | Actual client data, restricted access |

**Pipeline (target):** format/lint -> static type checks -> unit tests -> migration validation -> database integration/security tests -> E2E smoke tests -> manual review -> deploy staging -> controlled production release.

- GitHub `main` is a protected stable line where practical; build features on short-lived branches.
- Review PostgreSQL migrations before applying to shared environments; back up before destructive changes.
- Pin library versions and maintain documented rollback steps.
- Instrument server errors, job failures, billing exceptions and WhatsApp delivery/retry metrics. Do not log auth tokens or full private messages in error telemetry.

## 14. Testing gates

Minimum critical automated tests:
1. Cross-company API/RLS access denied for list, detail, export and storage URL.
2. Unassigned building manager cannot view or edit unrelated property.
3. Duplicate property/unit identifiers rejected under chosen uniqueness policy.
4. Concurrent attempts to create prohibited overlapping occupancy cannot both succeed.
5. Generating the same period's invoices twice produces no duplicates.
6. Payment proof alone never increases verified collections.
7. Retry of verified payment processing creates one receipt/allocation posting.
8. Posted receipt changes use authorized reversal/adjustment process.
9. Replayed WhatsApp webhook results in one canonical message and one permitted ticket/assignment.
10. AI emergency or ambiguous-identity input escalates safely rather than making autonomous high-risk decisions.
11. Signed handover record is preserved across amendments and checkout comparisons.
12. Access revocation works for API routes, exports and document reads.

Tests for features not yet implemented are planned coverage, not Phase 1 exit criteria.

## 15. Phase boundaries, decisions and acceptance

| Phase | Technical emphasis | Exit evidence |
|---|---|---|
| 1 — Foundation | Repo, auth, company/property hierarchy, RBAC/RLS, UI shell | Admin creates building/floors/units; scoped access tests pass |
| 2 — Residents | People/owner/occupancy history and overview | Move-in data visible only to permitted roles |
| 3 — Billing | Charge policies, invoice batch, payment verification | Idempotent billing and atomic payment posting tests |
| 4 — Maintenance | Tickets, workers, assignments, supervisor workspace | Traceable create -> assign -> resolve -> close |
| 5 — WhatsApp AI | Verified webhooks, durable tasks, AI intent, escalation | Safe resident-to-worker scenario with failure recovery |
| 6 — Extensions | Inventory, parking, complaints, leases, expenses, approved finance | Feature-specific pilot demonstrations |
| 7 — Release | Security, backups, stress/recovery, acceptance | Recorded go/no-go checklist and rollback plan |

### Phase 1 decision state
- **A01 / DL-P1-001 APPROVED:** multi-company-safe SaaS, one pilot company, server and database isolation.
- **A02 / DL-P1-003 and 013 APPROVED:** optional real blocks, mandatory floors directly linked to buildings, no default blocks, building-wide normalized active unit uniqueness.
- **A03 / DL-P1-004 and 008 APPROVED:** company administration plus explicitly bounded manager delegation and secure invite-only onboarding. DL-P1-002/005 mechanisms are TECHNICALLY APPROVED. Operator/recovery identity, detailed role defaults and delegation ceilings for actual staff remain PENDING; no implicit grant follows from role title.
- **A04 / DL-P1-006/009/015 TECHNICALLY APPROVED:** authenticated RLS plus guards, bounded transaction functions, temporal grants, immediate subsequent-request revocation, atomic audit and concurrency/idempotency controls.
- **A05 / DL-P1-011/012/014 TECHNICALLY APPROVED:** minimal profiles, later freshly authorized attachments and separate environment configurations. Region/residency/budget/recovery/retention and resident-sensitive-data policy remain PENDING before affected use. Local unrelated work need not wait.

### Decisions before later phases
- Billing payer rules, receipt verification and refund handling (P3).
- Worker response windows, emergency escalation, vendor permissions (P4).
- WhatsApp provider, language, opt-in, job runner, AI allowed actions (P5).
- Legal templates, damages/deposit handling and financial ledger scope (P6).

Approval evidence and unresolved subitems are recorded in `docs/02-management/DECISION_LOG.md`. Follow AGENTS precedence; proposals cannot override approvals. Do not silently revise approved interfaces or turn pending policy into a default privilege.

## 16. First Codex implementation boundary

After `DATABASE_ERD.md`, `ROLES_PERMISSIONS.md`, `PHASE_01_FOUNDATION.md` and `AGENTS.md` are accepted, Codex may implement **only Phase 1**:

1. Repository setup with Next.js/TypeScript, lint and test commands.
2. Neon connection, login/session and application membership checks.
3. Company/building/optional-block/mandatory-floor/unit migrations and RLS policies; no artificial blocks.
4. Restricted create/list/edit screens for buildings and units.
5. A minimal occupancy-independent dashboard showing real unit counts.
6. Database and API tests for company/property isolation, building-wide duplicate units, archive/restore and delegated invitations/grants.

**Do not** build billing, AI, WhatsApp, lease, maintenance or developer-sales features in the initial feature branch.

---

**Document status:** Phase 1 technical directions synchronized on 2026-10-27 with explicit founder instructions and decision-log traceability. Pending policy and later modules are not approved by this update. No provider capability or implemented functionality is asserted as verified.
