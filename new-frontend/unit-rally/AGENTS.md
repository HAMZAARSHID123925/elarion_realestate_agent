# AGENTS.md — Elarion Building Management Platform

**Status:** Phase 1 instructions synchronized with founder decisions (v0.2, 2026-10-27)
**Owner:** Elarion
**Scope:** Occupied residential building operations only.

## 1. Mission and non-negotiable scope

Build a secure, maintainable, multi-company building management application for occupied apartments, residential towers, and high-rises in Pakistan. The product serves building administrators and their authorized staff.

**In scope:** properties/buildings/blocks/floors/units; owners, residents and occupancy; recurring building charges and verified collections; maintenance requests and staff/vendor assignments; WhatsApp-assisted maintenance; complaints; furnished handover and checkout records; parking; leases where relevant; operational expenses; role-aware dashboards; audit and reporting.

**Permanently out of scope:** apartment developer sales ERP, customer sales leads, booking files, unit sales installments, unit sale allocations, transfer files, merge files, and developer sales dashboards. Do not reintroduce these as placeholders, menu items, database tables or speculative future features.

## 2. Source-of-truth documents and precedence

Read relevant specifications before implementing work:

1. `docs/00-master/MASTER_SDD.md` — product requirements and scope.
2. `docs/00-master/SYSTEM_ARCHITECTURE.md` — technical boundaries and patterns.
3. `docs/00-master/DATABASE_ERD.md` — conceptual entities, relationships and constraints.
4. `docs/00-master/ROLES_PERMISSIONS.md` — access and approval policies.
5. `docs/00-master/DESIGN_SYSTEM.md` — UI patterns and styling.
6. `docs/01-phases/PHASE_01_FOUNDATION.md` — first development phase.
7. Future `docs/01-phases/PHASE_*.md` — relevant later phase, once approved.
8. `docs/02-management/DECISION_LOG.md` — approved decisions and unresolved questions, when it exists.

Priority when sources disagree: explicit latest founder scope decision > approved decision log > Master SDD > approved phase SDD for its bounded implementation > specialized technical specification. **Do not silently resolve contradictions**; note the conflicting clauses and request a decision when it affects correctness or data integrity. If a referenced file does not exist, report it; do not fabricate its contents.

Documentation is a specification, not evidence that functionality has already been implemented. Verify the codebase before claiming anything is working.

## 3. Solo-developer architecture

Preferred initial stack, subject to the architecture SDD:

- Next.js App Router + TypeScript for web UI and server functionality.
- Tailwind CSS and shadcn/ui for reusable UI components.
- Neon PostgreSQL with Drizzle ORM; authentication and private file-storage providers pending (DL-P1-020/021).
- Do not use Docker or Supabase CLI. Use pooled DATABASE_URL for application access and separate direct DATABASE_URL_DIRECT for reviewed migrations. No remote schema write before target verification and explicit first-write approval. PostgreSQL RLS and trusted, database-verified identity context remain mandatory; see SYSTEM_ARCHITECTURE section 4 and DL-P1-022.
- One GitHub repository; deploy Next.js through Vercel when configured.
- Start with a modular application, not independently deployed microservices.

Keep business rules in server-only modules (for example `src/server/`). Route handlers and server actions must validate input, check authorization and call shared domain services. Never rely on client-side checks for business security. Do not add NestJS, Prisma, Redis, external queues or new services without a documented, approved need; evaluate simpler existing infrastructure first. For delayed/retryable WhatsApp and AI tasks, design durable asynchronous processing rather than long-running HTTP handlers.

## 4. Data modeling constraints

- Maintain `company -> building -> optional block -> mandatory floor -> unit`. Floors always reference a building and may reference a real block in that building; units require a valid floor. Never create artificial/default blocks. Enforce company/building/block/floor consistency in the database.
- Unit numbers are unique across the entire building among non-archived units, using one normalized identifier key while preserving the display value. Enforce concurrent creation and restore conflicts in the database.
- Soft archive operational master records without deleting history. Reject parent archive with active descendants; restore requires active ancestors and no normalized identifier conflict. Archived identifiers may be reused.
- Model physical unit, person, ownership, occupancy and lease as distinct concepts. One owner need not be the current resident.
- Tenant/company segregation must be enforced on the server and database, including direct URLs, exports, attachments and background jobs.
- Use UUIDs or the ID conventions specified by the approved ERD; use foreign keys, unique constraints and indexes appropriate to query patterns.
- Use explicit effective dates and history for ownership, occupancy, staff assignments and status changes. Do not overwrite history that may be needed for audits.
- Apply schema modifications through reviewed, versioned SQL migrations. Never reset or destructively mutate non-development databases without specific approval and a recovery plan.
- Keep financial posting atomic, idempotent and traceable. Unverified payment evidence must not be counted as collected. Posted financial transactions should be reversed/corrected through auditable workflows, not silently edited.
- Store timestamps with clear timezone handling; display building-local dates/times consistently.

## 5. Authentication, authorization and sensitive data

- Default deny: users may access only their company, assigned properties and permitted actions.
- Company Admins manage company-wide memberships, roles and access. Property Managers may invite or grant only within an explicitly delegated building, using `property.access.delegate` and explicit role/permission ceilings. A manager cannot provision companies, grant company-wide privileges, self-escalate, widen delegation or modify unrelated property access.
- No public signup. Invitations require verified-recipient, single-use acceptance; recheck current inviter authority and delegation ceilings at acceptance.
- Enforce server-side permissions for read, create, update, approve, export and document download operations.
- Implement least privilege and separation of duties for payment verification, refunds, write-offs and other sensitive decisions.
- Never expose privileged provider keys, database credentials, AI API keys or webhook signing secrets in browser bundles or Git commits.
- Protect CNIC, addresses, phone numbers, financial records and resident photos; minimize collection and mask sensitive values when possible.
- Private media access must be explicitly authorized and time-limited where appropriate.
- Maintain auditable actor, action, entity, timestamp and relevant before/after references for consequential events.
- Use secure webhook verification, replay protection and idempotency for third-party events.

## 6. AI and WhatsApp boundaries

- AI may classify, summarize, draft and request **pre-authorized** maintenance actions only.
- Deterministic policy code decides whether an action is permitted. Do not let model output bypass permissions, approval limits or ticket state transitions.
- Require human authorization for spending commitments, financial posting, sensitive access decisions, emergency/safety decisions and consequential resident actions.
- Never invent worker acceptance, appointment time, ETA, payment confirmation or completion status.
- Preserve ticket linkage, message identifiers, conversation audit events and retry-safe processing.
- Use official supported WhatsApp business integrations and respect communication consent/template requirements.

## 7. Frontend and dashboard rules

- One application with permission-scoped dashboard views: Executive/Super Admin, Property Manager, Finance/Collections and Maintenance Supervisor. Maintenance Worker is an optional lightweight workspace; Elarion platform administration is a separate internal concern.
- Sidebar items, calls to action and KPI drill-down links should correspond to permitted working features.
- A KPI must use real authorized data once the module is integrated. Label seed/demo values clearly; do not present mock data as real.
- Design accessible, responsive desktop and mobile screens, including loading, empty, error and unauthorized states.
- Reuse design tokens/components defined by `DESIGN_SYSTEM.md`; do not independently restyle each screen.
- Exclude apartment sales UI and navigation permanently.

## 8. Task execution protocol for Codex

For each task:

1. Read this file and the relevant Master/phase/technical specifications.
2. Inspect current code, migrations, tests and existing conventions.
3. Restate the narrowly bounded goal, touched files, dependencies and acceptance checks.
4. Identify blocking ambiguities; do not invent financial policies, approval thresholds, fee schedules, or legal clauses.
5. Implement the smallest coherent vertical slice, with UI + server logic + persistence + authorization + tests as needed.
6. Run appropriate checks; report results accurately, including any tests that could not run.
7. Summarize changed files, behavior, migration impact, security considerations, open issues and exact manual verification steps.
8. Do not mark a feature complete until acceptance criteria have been verified.

Prefer small reviewable changes. Do not change unrelated modules, rewrite the entire codebase or introduce new dependencies just to complete a bounded task.

## 9. Testing expectations

At minimum, use appropriate lint/type checks, unit tests for business logic, integration tests for data integrity and authorization, and end-to-end tests for core workflows. Particularly test:

- Cross-company and cross-property access denials.
- Unauthorized deep-link, API, export and attachment access.
- Duplicate normalized unit identifiers across a building, including different blocks/floors, concurrent writes, archive/reuse and conflicting restore.
- Delegated invitations/access grants: no company-admin grants, self-escalation, ceiling bypass or unrelated-building changes, including direct database calls and revoked-inviter acceptance.
- Invalid status transitions and overlapping occupancy where not permitted.
- Idempotent monthly invoice generation and payment processing.
- Payment proof pending verification vs genuinely posted collection.
- Duplicate WhatsApp webhooks, missing worker acknowledgment and escalation paths.
- Correct dashboard metrics after state transitions.

Use fake/sample personal data in tests and demos; never seed real residents or financial data into development environments.

## 10. Git, environments and release safeguards

- Use short-lived feature branches for significant work, review diffs before merging and keep `main` deployable.
- Do not commit `.env*` secrets, credentials, production exports or private attachments. `.env.example` may contain names and safe placeholders only.
- Maintain separate local/development, staging and production configurations when rollout begins.
- Never apply production migrations, deploy to production, message actual residents or initiate payment-affecting actions without explicit human approval.
- Before a release, verify database backup/restore strategy, migration reversibility where feasible, permission tests, smoke tests and operational logging.

## 11. Phase 1 completion target

Initial implementation should enable this verified path:

**Authorized admin signs in -> creates a property -> creates optional block/tower, floors and units -> assigns a permitted property manager -> sees accurate unit counts on the dashboard.**

The assigned manager must be unable to access unauthorized properties. Do not begin billing, sales, AI automations or other later-phase features merely to make the interface appear complete.

## 12. Required completion report format

For every delivered task, give a concise report containing:

- **Implemented:** specific functionality and changed areas.
- **Validated:** commands/tests and pass/fail results.
- **Database/security impact:** migrations and access changes.
- **Remaining:** unsupported cases, open decisions and known risks.
- **Next task:** one small, logical continuation.
