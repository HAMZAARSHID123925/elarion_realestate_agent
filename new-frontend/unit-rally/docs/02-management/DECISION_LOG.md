# Elarion Building Management Platform — Decision Log

## DL-P2-001 — Household occupancy exclusivity

**APPROVED — bounded founder confirmation, 2026-10-31 conversation.** In response
to the explicit Phase 2 choice, founder selected “One household; multiple members”.
Implement one non-overlapping household period per unit with multiple household
members. This does not approve any Phase 2 permission grants, sensitive-field
audience, contact policy, co-ownership shares, legal title workflow, correction/
backdating authority or remote migration. Master SDD D04 is resolved to this extent.
Local draft details: docs/01-phases/PHASE_02_RESIDENTS_OCCUPANCY.md. Existing unrelated
approvals and pending decisions remain unchanged.

**Version:** 0.2 — founder approval and technical-direction synchronization
**Prepared:** 2026-10-27
**Owner:** Elarion business owner / solo developer
**Status:** Synchronized register — approvals are bounded; see individual dispositions
**Scope:** Phase 1 architecture decisions for an occupied-building-management SaaS.

## 1. Authority, evidence and approval rules

This register records explicit founder approvals and accepted technical directions dated 2026-10-27. It does not certify implementation or authorize deployment. Seven founder policies are APPROVED; accepted technical mechanisms are TECHNICALLY APPROVED within their stated bounds. Unspecified business/operational subitems remain PENDING and do not inherit approval.

The current user instruction establishes a single-developer SaaS for occupied-building management. Apartment developer sales, booking files, installment sales, sale allocations, transfer files and merge files are permanently excluded. This boundary is not reopened as a decision or technical option here. Operational ownership history, occupancy, rental agreements and building-charge collection remain distinct from sales.

Sources read in full: root `AGENTS.md`; all five existing files in `docs/00-master/`; and the only existing phase document, `docs/01-phases/PHASE_01_FOUNDATION.md`. The preceding architecture audit in this chat informed issue discovery; document paths and section headings below provide the primary evidence. No later-phase SDDs were found in the phase directory. At initial proposal preparation the management directory/decision log did not exist; this log now exists. The development tracker remains absent and will be created during authorized implementation. No claim is made about implemented application behavior.

Decision references use repository-relative paths, resolved from `D:\unit-rally\unit-rally`. DL identifiers are new register identifiers; existing Master Dxx, Architecture Axx and Foundation Fxx identifiers remain source references, not approval records.

**Confirmation types:**

- **Business:** owner must confirm operating policy, customer expectations, privacy, scope, costs or access authority.
- **Technical:** solo developer/architect must review implementation design; this register does not authorize it automatically.
- **Mixed:** owner confirms policy; technical reviewer confirms the mechanism and acceptance tests separately.

Approval evidence: the founder explicitly supplied the documentation-synchronization instruction in this conversation on 2026-10-27, attachment C:\Users\ali\.codex\attachments\7d872a43-0104-4a83-8cdd-0ba3d4467777\Pasted text.txt, sections A (seven confirmed business decisions), B (accepted technical directions), C (pending policy), D–F (authorized documentation scope and validation). Approver: founder, via this user instruction; no separate name or signature is inferred. This version synchronizes the seven existing instruction/SDD files alongside this register only. Approval does not authorize code, migrations, installation, Git commits/pushes, deployment or external/paid infrastructure. Historical conflicts/options below explain traceability; the current disposition is normative. Pending policy blocks only dependent work; unrelated local synthetic-data development may proceed.

## 2. Decision index and source mapping

Founder-approved policies: DL-P1-001/003/004/007/008/013/016. Remaining listed mechanisms are TECHNICALLY APPROVED, with explicitly PENDING business subitems. IDs are unchanged; source Dxx/Axx/Fxx references remain traceability, not separate approvals.

| ID | Decision | Confirmation | Source decision mapping | Gate | Approval state |
|---|---|---|---|---|---|
| DL-P1-001 | SaaS tenancy and pilot rollout | Mixed | Master D01/D02; Architecture A01; Foundation F01 | Tenancy design / pilot acceptance | APPROVED policy; separate pending subitems |
| DL-P1-002 | Company provisioning and first administrator | Mixed | Architecture A03; Foundation F03 | Provisioning | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-003 | Property, block, floor and unit hierarchy | Mixed | Architecture A02; Foundation F02 | Hierarchy migrations/forms | APPROVED policy; separate pending subitems |
| DL-P1-004 | Company and property-scoped role grants | Mixed | Architecture A03; Foundation F04 | RBAC/RLS | APPROVED policy; separate pending subitems |
| DL-P1-005 | Canonical permission naming and default grants | Mixed | Architecture A03; Foundation section 7 | Permission seeds/guards | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-006 | Supabase RLS and privileged database access | Technical | Architecture A04; Foundation F06 | Data layer/policies | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-007 | Archive, restore and identifier reuse | Mixed | Foundation F05 | Lifecycle constraints/operations | APPROVED policy; separate pending subitems |
| DL-P1-008 | Invitations and authentication lifecycle | Mixed | Foundation sections 3, 8, 10 | Auth/team workflow | APPROVED policy; separate pending subitems |
| DL-P1-009 | Revocation, access history and audit integrity | Mixed | Foundation sections 6, 7; AGENTS section 4 | Authorization/audit | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-010 | Dashboard scope, counts and freshness | Mixed | Design section 14; Foundation sections 1, 8 | Dashboard implementation | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-011 | Sensitive records and shared profile visibility | Mixed | Architecture A05; Master D03; roles section 14 | P1 profiles; P2 sensitive data | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-012 | Private attachments and download semantics | Mixed | Architecture A05; roles section 7 | Storage integration, normally later | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-013 | Required fields, identifiers, area and timezone | Mixed | Foundation F07 | Form/schema validation | APPROVED policy; separate pending subitems |
| DL-P1-014 | Environments, hosting and recovery | Mixed | Master D12; Architecture A05; Foundation F08 | Setup / staging / live data | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-015 | Server operation and transaction conventions | Technical | Architecture A04; Foundation sections 5, 9 | Domain service design | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-016 | Design baseline and localization | Business | Foundation F09; Design section 14 | UI baseline/sign-off | APPROVED policy; separate pending subitems |
| DL-P1-017 | Phase boundaries, dependencies and acceptance evidence | Mixed | Foundation sections 10–13 | Backlog/acceptance baseline | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |
| DL-P1-018 | Specification precedence and approval traceability | Mixed | Master section 13; AGENTS section 2 | Specification synchronization | TECHNICALLY APPROVED mechanism; policy subitems PENDING where listed |

## 3. Decision dispositions and historical alternatives

### DL-P1-001 — SaaS tenancy and pilot rollout

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms first pilot, unit count, current workflow and rollout size; technical reviewer confirms tenant isolation.

**Relevant SDDs:** `docs/00-master/MASTER_SDD.md`, “12. Open founder/product decisions — resolve before affected phase” (D01/D02); `docs/00-master/SYSTEM_ARCHITECTURE.md`, “15. Phase boundaries, decisions and acceptance” (A01); `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F01).

**Historical source conflict/missing requirement (resolved only as stated below):** The user now identifies the product as SaaS, while the SDDs still leave single-company versus SaaS tenancy open. The first pilot building, scale and onboarding schedule remain unknown. SaaS intent does not establish how many live companies launch initially.

**Historical alternatives (not blanket-approved):** (A) Shared database with company-scoped records and tested isolation; (B) separate project/database per company; (C) single-company implementation followed by a tenancy redesign.

**Current disposition and rationale:** APPROVED: multi-company-safe SaaS with one company initially onboarded for the pilot; enforce isolation at server and database layers. Two synthetic companies remain required for acceptance. PENDING: pilot building identity, scale and manual workflow before pilot acceptance; these do not change approved tenancy architecture.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** company-consistent references on tenant data. **Permissions:** resolve active membership in exactly one trusted company context per operation; support explicit company switching. **UI:** company identity and scoped selector, no combined tenant dashboard. **Tests:** two companies, a multi-company user, forged context and switching/cache isolation.

### DL-P1-002 — Company provisioning and first administrator

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner identifies the provisioning operator and first-admin verification/recovery authority; technical reviewer designs bootstrap safety.

**Relevant SDDs:** `docs/00-master/SYSTEM_ARCHITECTURE.md`, “15. Phase boundaries, decisions and acceptance” (A03); `docs/00-master/ROLES_PERMISSIONS.md`, “11. Company administration and platform support”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F03), “7. Role/permission implementation”.

**Historical source conflict/missing requirement (resolved only as stated below):** Restricted bootstrap is proposed, but operator identity, first-admin activation, duplicate/retry behavior, partial Auth failures and loss of the final administrator are undefined. A platform control UI is not approved for P1.

**Historical alternatives (not blanket-approved):** (A) Restricted operator CLI; (B) separate protected provisioning UI; (C) public self-service with a separately designed approval/abuse process.

**Current disposition and rationale:** TECHNICALLY APPROVED: restricted, verified, idempotent provisioning; use an operator-only CLI for the initial mechanism, durable pending provisioning/recipient intent and safe retry state. External Auth operations are not one transaction with PostgreSQL; application activation/grants/audit commit atomically only for the verified intended recipient. No public provisioning or default customer-support access. PENDING: actual operator identity, first-admin verification/recovery authority and final-admin recovery/removal policy before affected live onboarding. Final-admin protection remains proposed pending policy, not an invented approval.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** provisioning state, retry reference and atomic application grants. **Permissions:** operator-only capability, no routine customer-data grant. **UI:** invitation/activation state; no public tenant creation. **Tests:** repeated bootstrap, wrong recipient, partial failure, cross-company admin assignment and final-admin removal/recovery.

### DL-P1-003 — Property/building/block/floor/unit hierarchy

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms supported physical structures and floor requirements; technical reviewer confirms keys and constraints.

**Relevant SDDs:** `docs/00-master/MASTER_SDD.md`, “3.1 Property hierarchy”; `docs/00-master/SYSTEM_ARCHITECTURE.md`, “4. Customer and property isolation”; `docs/00-master/DATABASE_ERD.md`, “3.2 Buildings, people and occupancy”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F02), “6. Proposed data entities for Phase 01”, “12. Quality gates and definition of done”.

**Historical source conflict/missing requirement (resolved only as stated below):** Master/Architecture mark both block and floor optional; Foundation proposes a default block and mandatory floor chain. AGENTS section 4 also describes a floor in the chain. Parent nullability and default-parent semantics are therefore unsettled.

**Historical alternatives (not blanket-approved):** (A) Mandatory stored block and floor, default block when absent in the real building; (B) optional block/floor foreign keys with explicit valid hierarchy variants; (C) synthetic defaults for both block and floor.

**Current disposition and rationale:** APPROVED (replaces original default-block recommendation): Company → Building → Optional real Block → Mandatory Floor → Unit. No artificial/default blocks. Every floor stores company_id/property_id and optional block_id constrained to that same building/company; every unit requires a valid same-building floor. Derive unit block from floor rather than duplicate nullable parent data. Composite FKs preserve hierarchy. Floor-label constraints distinguish per-real-block and building no-block groups. No floorless unit. Technical SQL details require review/tests, not a new business approval.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Current impact:** **Database:** mandatory building/floor references, nullable real block, composite consistency constraints; building-wide active unit uniqueness. **Permissions:** descendants remain site-scoped. **UI:** blockless and real-block floor paths, no default block. **Tests:** no floorless unit or mismatched parents; duplicate number across blocks/floors of one building rejected, different buildings allowed.

### DL-P1-004 — Company and property-scoped role grants

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms multi-company staff, per-site duties and company-wide administrator scope; technical reviewer confirms grant representation.

**Relevant SDDs:** `docs/00-master/ROLES_PERMISSIONS.md`, “2. Identity, scope and boundaries”, “3. Default roles and primary dashboard”, “5. Proposed default module access matrix”; `docs/00-master/DATABASE_ERD.md`, “3.1 Tenant, access and identity”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “7. Role/permission implementation” (also F04 in section 4).

**Historical source conflict/missing requirement (resolved only as stated below):** Membership roles and property_access are independent relations. The documents do not specify whether Manager at A plus Finance at B means both roles at both sites. Company-wide grants versus site grants, future-property inheritance and company selection for multi-company users are not explicit.

**Historical alternatives (not blanket-approved):** (A) Union membership roles across all assigned properties; (B) role grants explicitly scoped to company or a specific property; (C) one role per membership, restricting combinations.

**Current disposition and rationale:** APPROVED: Company Admins manage company-wide membership, roles and access; managers may invite/grant permitted property access only where explicitly delegated. Implement property.access.delegate paired with an effective-dated Company-Admin-issued per-building delegation record and allowed role/permission ceilings. Target grants must be property-scoped, role-allowed, and a subset of ceiling AND delegator current property permissions. Managers cannot provision companies, grant Company Admin/company-wide/admin/delegation privileges, self-target/escalate, widen/delegate delegation, edit roles, reactivate suspended company memberships or modify unrelated access. Recheck at action/acceptance and direct DB paths. Derive property_access from scoped grants. PENDING: detailed default role assignments, actual staff ceilings and multi-company staff eligibility. No implied grants from role titles.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** scope-bearing role grants and same-company constraints; property_access is a derived view, not an independent grant source. **Permissions:** resolve permission and scope together, not as independent unions. **UI:** assignment shows role plus scope and all-properties consequence. **Tests:** Manager A/Finance B cannot finance A or manage B; foreign-company role rejected; suspended/expired grants denied.

### DL-P1-005 — Canonical permission naming and default grants

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Technical reviewer selects vocabulary; owner approves the action-to-role matrix and delegation limits.

**Relevant SDDs:** `docs/00-master/SYSTEM_ARCHITECTURE.md`, “7.1 Read example: property overview”; `docs/00-master/ROLES_PERMISSIONS.md`, “4. Permission vocabulary”, “5. Proposed default module access matrix”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “7. Role/permission implementation”, “9. Server operations and API contracts”.

**Historical source conflict/missing requirement (resolved only as stated below):** Architecture uses `reports.view`; Roles uses `report.read`; Foundation adds `dashboard.executive.read`, `company.membership.manage`, `property.access.manage` and `unit.archive`. Restore, manager overview, block/floor actions and exact delegation grants lack one canonical mapping.

**Historical alternatives (not blanket-approved):** (A) Accept aliases; (B) one versioned action catalog and explicit operation mapping; (C) coarse role-name checks.

**Current disposition and rationale:** TECHNICALLY APPROVED: one versioned canonical catalog and operation mapping. P1 v1 keys: property.read/create/update/archive/restore; unit.read/create/update/archive/restore; company.members.read/invite/manage; company.roles.manage; property.access.manage; property.access.delegate; dashboard.executive.read; dashboard.property.read; audit.read. Slash notation expands to dotted keys. Block/floor writes use corresponding property operation guards. Company-wide administration uses company-scope Admin authority; managers use only the non-onward-delegable property.access.delegate path plus ceilings. Unknown keys/aliases deny. Provisioning is an internal operator capability. Exact operation mapping is ROLES_PERMISSIONS section 4.1. PENDING: detailed operational role defaults and audit audiences before grant/read activation; catalog acceptance alone grants nothing.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** unique immutable permission keys and reviewed seed mapping. **Permissions:** one typed catalog shared by guards/policy mappings. **UI:** capabilities generate actions/navigation. **Tests:** every logical operation has a key; manager mutations denied by default; unknown keys fail closed; role administration cannot grant authority outside approved boundaries.

### DL-P1-006 — Supabase RLS versus server-privileged database access

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Technical; policy behavior depends on DL-P1-004/005.

**Relevant SDDs:** `docs/00-master/SYSTEM_ARCHITECTURE.md`, “4. Customer and property isolation”, “7. Request flows and transactional boundaries”, “15. Phase boundaries, decisions and acceptance” (A04); `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F06), “5. Technical boundaries”.

**Historical source conflict/missing requirement (resolved only as stated below):** Foundation F06 proposes privileged server operations; Architecture discourages blanket service access as ordinary application access. Routine identity propagation, mutation permissions and transaction execution are not selected. Both layers require authorization; neither makes RLS alone sufficient.

**Historical alternatives (not blanket-approved):** (A) User-authenticated server database access subject to RLS, plus bounded transactional functions; (B) privileged application access for routine queries with server guards; (C) restricted direct SQL application role with explicit identity/RLS context.

**Current disposition and rationale:** TECHNICALLY APPROVED: user-authenticated RLS-constrained ordinary DB access plus explicit server guards; no generic service-role gateway. Use narrowly granted transactional functions, invoker where sufficient; definer functions require explicit caller/action/company/property/delegation checks, fixed safe search path and least execution grants. All direct API/function paths enforce domain invariants. Service credentials only for named restricted operations such as bootstrap. Policy SQL/helper recursion/identity propagation require review and real authenticated tests during implementation.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** RLS for business/access tables, constrained functions, no unauthenticated business grants. **Permissions:** authoritative active membership checks, including direct function calls. **UI:** no service secrets or security reliance on controls. **Tests:** real authenticated database sessions, direct mutation/function attempts, cross-company/property denial and privilege-bypass regressions.

### DL-P1-007 — Archive, restore and identifier reuse

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms archival eligibility, historic visibility and reuse expectations; technical reviewer designs concurrency constraints.

**Relevant SDDs:** `docs/00-master/DATABASE_ERD.md`, “1. Purpose and boundaries”, “4. Integrity and security invariants”, “5. Recommended indexes and constraints”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F05), “6. Proposed data entities for Phase 01”, “9. Server operations and API contracts”.

**Historical source conflict/missing requirement (resolved only as stated below):** Active-only uniqueness and soft archive are proposed, but restore, identifier reuse, parent propagation and referenced-record eligibility are undefined. Archive actions are required without a complete operation contract. deleted_at/archived_at naming is inconsistent.

**Historical alternatives (not blanket-approved):** (A) Reserve identifiers forever; (B) allow reuse after archive with restore conflict detection; (C) delete unused records and archive referenced records.

**Current disposition and rationale:** APPROVED: soft archive operational master records; preserve UUID/history/audit; allow reuse of archived normalized identifiers; restore rejects conflicts. Implement parent integrity by rejecting parent archive with active descendants and child writes under archived ancestors; no cascading activation/deletion. Restore top-down under active ancestors with unique-constraint/conflict checks and race-safe locks. Restoring records never revives revoked/expired grants. Unit uniqueness remains building-wide under DL-P1-013. PENDING: future module-specific operational-reference restrictions before those modules ship; no financial/history deletion policy is invented.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** partial unique indexes, lifecycle checks and transaction locks. **Permissions:** separate archive/restore capabilities. **UI:** impact confirmation, archived filter and clear restore conflict. **Tests:** concurrent reuse/restore, archived-parent write, active-child archive rejection, history retention and audit atomicity.

### DL-P1-008 — Invitations and authentication lifecycle

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms invitation-only access and administrative authority; technical reviewer selects supported Auth configuration and security controls.

**Relevant SDDs:** `docs/01-phases/PHASE_01_FOUNDATION.md`, “3. Scope”, “8. Phase 01 screens and UX contracts”, “10. Codex implementation backlog — execute in order”; `docs/00-master/ROLES_PERMISSIONS.md`, “9. Authentication and authorization sequence”, “11. Company administration and platform support”.

**Historical source conflict/missing requirement (resolved only as stated below):** Login/reset/invite are included, but login method, verified recipient binding, invitation expiry, resend, existing-user handling and replay behavior are unspecified. Invitation delivery failures must not activate access accidentally.

**Historical alternatives (not blanket-approved):** (A) Invite-only email/password with reset; (B) invite-only passwordless email; (C) public signup with separately approved membership onboarding.

**Current disposition and rationale:** APPROVED: no public self-signup. Company Admins may invite employees; managers may issue only restricted property invitations satisfying DL-P1-004. Bind acceptance to verified recipient, consume once atomically with intended scoped grants/audit, prevent privilege escalation. Pending intent grants no access. Recheck current inviter/delegation/role permissions at acceptance; expired/revoked/superseded invitations deny. New recipients receive only minimal company membership plus approved property grant; suspended membership needs Company Admin review. PENDING TECHNICAL SETUP: verify/select login mechanism, expiry/rate-limit/session configuration before flow enablement; email/password was a proposal, not a founder-confirmed business requirement. Detailed staff defaults/ceilings remain pending under DL-P1-004/005.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** invitation intent/history with unique consumption and references to approved grants. **Permissions:** trusted invite authority and current company scope. **UI:** pending/expired/revoked/resend states and safe reset messages. **Tests:** wrong identity, expiry, replay, revoked inviter, duplicate invite, existing multi-company user and failed delivery/retry.

### DL-P1-009 — Revocation, access history and audit integrity

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Immediate future-request denial is already documented; owner confirms audit audiences and retention; technical reviewer selects temporal and transaction behavior.

**Relevant SDDs:** `AGENTS.md`, “4. Data modeling constraints”; `docs/00-master/DATABASE_ERD.md`, “3.1 Tenant, access and identity”, “3.6 Communications, documents and audit”; `docs/00-master/ROLES_PERMISSIONS.md`, “9. Authentication and authorization sequence”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “6. Proposed data entities for Phase 01”, “7. Role/permission implementation”.

**Historical source conflict/missing requirement (resolved only as stated below):** Current grants lack explicit effective dates despite the staff-history requirement. Audit columns differ: created_at versus occurred_at, actor_type versus actor_id-only, references versus metadata. Cache/in-flight behavior and business-write/audit atomicity are not settled.

**Historical alternatives (not blanket-approved):** (A) Mutable current grants with audit reconstruction; (B) effective-dated grant history plus append-only audit; (C) full event-sourced authorization.

**Current disposition and rationale:** TECHNICALLY APPROVED: effective-dated grants, immediate subsequent-request revocation enforcement, current checks inside writes, atomic mutation+audit and serialized sensitive revocation/write races. Use stable membership identity and dated grant/revoke history without full event sourcing. Canonical audit fields: actor_type/actor_id, company or explicit provisioning context, optional property, action/entity, occurred_at and minimized before/after references/metadata. Ordinary roles cannot fabricate/edit/delete audit. PENDING: audit read audiences/fields and retention period before disclosure/purge policies; no indefinite retention business approval is inferred.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** temporal grant records and immutable application audit; scoped audit query indexes. **Permissions:** no client writes/edits to audit and no stale authorization decisions. **UI:** grant/revoke history, safe denied state after revocation. **Tests:** role/property/membership revocation on next request, cached deep links, concurrent revoke/write ordering, audit failure rollback and prohibited audit updates.

### DL-P1-010 — Dashboard KPI scope and counting rules

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms count meaning and overview audiences; technical reviewer implements formulas and freshness.

**Relevant SDDs:** `docs/00-master/MASTER_SDD.md`, “5. Dashboard specifications — summary”; `docs/00-master/DESIGN_SYSTEM.md`, “2.2 Dashboard views”, “13. Initial screen inventory by phase”, “14. Decisions awaiting product approval”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “1. Objective and completion demonstration”, “8. Phase 01 screens and UX contracts”.

**Historical source conflict/missing requirement (resolved only as stated below):** P1 requires Executive and basic Property Operations, while Design schedules Property Operations in P2. Registered totals lack agreed archive/ancestor handling, default-block presentation, permission intersection and refresh semantics.

**Historical alternatives (not blanket-approved):** (A) Active-only live counts with separate archived lists; (B) historical/all-record totals; (C) maintained summary tables/cached aggregates.

**Current disposition and rationale:** TECHNICALLY APPROVED: distinct authorized active-only building/unit counts. Active unit means non-archived under active building/floor/optional block ancestors; dashboard permissions intersect underlying record reads. All permitted scope is within current company and actual grants, never cross-company. Do not multiply counts through grant joins. Label Registered active units, refresh on navigation/manual refresh/committed mutations and show as-of/loading/error separately from zero. Drill-down uses identical scope/filter. Omit block KPI as P1 simplification; no occupancy/finance/maintenance metrics. Basic manager overview is P1; resident operations P2.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** scoped indexed count queries, no editable counters. **Permissions:** dashboard and underlying record-read scopes intersect; all-properties never means all companies. **UI:** count labels and matching filtered drill-downs. **Tests:** three units, archived ancestors, duplicate grants, differing permissions, zero/error, company switch and revocation.

### DL-P1-011 — Sensitive records and shared profile visibility

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms legitimate data collection, disclosure, retention and support access; technical reviewer defines row/column boundaries.

**Relevant SDDs:** `docs/00-master/DATABASE_ERD.md`, “3.1 Tenant, access and identity”, “3.2 Buildings, people and occupancy”; `docs/00-master/ROLES_PERMISSIONS.md`, “2. Identity, scope and boundaries”, “7. Sensitive information, privacy and documents”, “14. Open decisions / founder approval required”; `docs/00-master/SYSTEM_ARCHITECTURE.md`, “15. Phase boundaries, decisions and acceptance” (A05).

**Historical source conflict/missing requirement (resolved only as stated below):** profiles are global Auth-linked records; people are company-scoped without direct property_id. Per-property staff restrictions do not define visibility of shared identities, contacts or related units. Architecture lists identity rules before P1, while Master D03 schedules resident/CNIC rules for P2.

**Historical alternatives (not blanket-approved):** (A) Company-wide identity directory; (B) relationship-scoped minimal projections with separately protected sensitive fields; (C) duplicate identity records for every property.

**Current disposition and rationale:** TECHNICALLY APPROVED: minimal self/team profile projection with underlying database/API field protection, not UI-only omission. Company Admin team management does not expose foreign-company profiles/memberships. Manager target resolution reveals only minimum data needed for permitted grant/invite, not a directory. Defer resident/CNIC collection to P2 and do not grant routine platform support access. PENDING: sensitive resident-data purposes, sharing/unmasking, retention, team/audit audiences beyond approved operations and any future support access procedure before affected disclosure.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** projections/restricted field storage, relationship-based policies before P2. **Permissions:** team read is distinct from arbitrary profile access and resident sensitive read. **UI:** minimal names/contact data; masking and purpose prompts where later justified. **Tests:** unrelated profiles, shared-person unauthorized units, search/count leakage, sensitive column access and export redaction.

### DL-P1-012 — Private attachments and download semantics

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms sharing/revocation expectations, file categories, retention and malware policy; technical reviewer confirms access mechanism.

**Relevant SDDs:** `docs/00-master/SYSTEM_ARCHITECTURE.md`, “9. Documents and file generation”; `docs/00-master/DATABASE_ERD.md`, “3.6 Communications, documents and audit”, “7. Phase-by-phase table delivery”; `docs/00-master/ROLES_PERMISSIONS.md`, “7. Sensitive information, privacy and documents”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “5. Technical boundaries”.

**Historical source conflict/missing requirement (resolved only as stated below):** Private short-lived signed links coexist with a requirement that copied URLs not bypass authorization. The access contract must choose whether temporary bearer sharing is acceptable. documents has company_id but lacks an explicit property/entity linkage for per-site authorization. No P1 attachment workflow is required.

**Historical alternatives (not blanket-approved):** (A) Short-lived bearer URLs after authorization; (B) authenticated server download/preview that rechecks access for each request and does not expose reusable storage URLs; (C) controlled one-time retrieval tokens bound to a session.

**Current disposition and rationale:** TECHNICALLY APPROVED: no attachment/upload UI/document tables in P1. Future sensitive downloads require fresh session/action/company/property/entity authorization on each download/preview/range request, private storage and no public/shared caching. Use authenticated server delivery; do not expose reusable storage bearer URLs. Link metadata to authorized tenant-consistent entity/property. Bytes already delivered cannot be revoked. PENDING: categories, limits, malware/quarantine, sharing and retention before attachment integration.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** authorized document-to-record links and access events in the relevant later phase. **Permissions:** document read/download and export are explicit, category-sensitive actions. **UI:** protected previews and safe expiry/denial. **Tests:** guessed/copied endpoint without session, revoked access, range/preview requests, cross-property attachment and invalid file content/size.

### DL-P1-013 — Required fields, identifiers, area and timezone

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms minimum operational data, numbering scope, permitted area units and business timezone; technical reviewer defines normalization and validation.

**Relevant SDDs:** `docs/01-phases/PHASE_01_FOUNDATION.md`, “4. Decision state and bounded pending requirements” (F07), “6. Proposed data entities for Phase 01”, “8. Phase 01 screens and UX contracts”; `docs/00-master/DATABASE_ERD.md`, “3.2 Buildings, people and occupancy”, “5. Recommended indexes and constraints”; `docs/00-master/DESIGN_SYSTEM.md`, “7.1 Input types”.

**Historical source conflict/missing requirement (resolved only as stated below):** Address components, field limits, unit-type catalog, area units, identifier case/whitespace rules and property uniqueness are unapproved. Area_unit appears in Foundation but not ERD. Foundation's blanket timestamptz wording must not convert later date-only lease/billing dates into instants.

**Historical alternatives (not blanket-approved):** (A) Minimal fixed P1 validation; (B) configurable customer-defined forms; (C) defer validation to UI only (fails the documented database/security boundary).

**Current disposition and rationale:** APPROVED UNIT-NUMBER POLICY (replaces original per-block proposal): normalized unit_number_key must be unique across entire building for non-archived units regardless of block/floor, enforced by partial unique (company_id, property_id, unit_number_key) WHERE archived_at IS NULL. Preserve display spelling/punctuation/leading zeros. Use one normalization v1 contract: outer trim, Unicode NFC and deterministic case-insensitive canonicalization, verifying exact application/database parity during migration review. Concurrent duplicates admit one row; archived reuse allowed; conflicting restore rejected. PENDING BUSINESS: mandatory address fields, unit-type/area catalogs, property-name uniqueness, required lengths and business timezone default. Event instants use timestamptz and genuine dates use date. Unrelated local schema/services need not wait for catalogs.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** normalized unique keys, area checks/unit field and timezone validation. **Permissions:** server derives company and validates authorized parent IDs. **UI:** required labels, paired area inputs and explicit local time. **Tests:** whitespace/case duplicates, leading zeros, B1/Ground, decimal validation, timezone boundaries and date-only round trips.

### DL-P1-014 — Environments, hosting and recovery

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms region/data residency, budget, retention, RPO/RTO, incident owner and live rollout; technical reviewer verifies available provider capabilities and recovery procedure.

**Relevant SDDs:** `docs/00-master/MASTER_SDD.md`, “9. Security, privacy, quality and operational requirements”, “12. Open founder/product decisions — resolve before affected phase” (D12); `docs/00-master/SYSTEM_ARCHITECTURE.md`, “13. Environments, CI and deployment”, “15. Phase boundaries, decisions and acceptance” (A05); `docs/01-phases/PHASE_01_FOUNDATION.md`, section 4 (F08), “12. Quality gates and definition of done”.

**Historical source conflict/missing requirement (resolved only as stated below):** Regions, supported plans, backup coverage, restore evidence, log retention, service targets and operational ownership are unknown. D12 spans P1/P7, but live data needs recovery readiness before a pilot, not only P7. Staging is a phase exit requirement without configured hosting evidence.

**Historical alternatives (not blanket-approved):** (A) Isolated development, staging and production environments; (B) shared project with logical separation; (C) local-only until hosting approval, explicitly blocking staging acceptance.

**Current disposition and rationale:** TECHNICALLY APPROVED: separate dev/staging/prod configuration and credentials, synthetic non-production data, reviewed migration/recovery procedures and evidence before live data. Use isolated environments; no deployed/paid project or external infrastructure is authorized by this direction. PENDING: hosting region/residency/budget, provider plans/capabilities, recovery targets, backup/log/data retention, incident owner and live rollout. Those gate affected infrastructure/live-data operations and staging completion, not unrelated local development. Verify actual DB/object backup coverage when configured; no entitlement is assumed.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** isolated migration targets and recoverable backups. **Permissions:** separate credentials and restricted operators. **UI:** non-production environment indication and minimized error correlation. **Tests:** clean rebuild, staging smoke, secret separation, database/object restore and failed-release recovery; no P1 staging pass without evidence.

### DL-P1-015 — Server operations and transaction conventions

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Technical. Does not settle later financial recognition, fees, thresholds or refunds.

**Relevant SDDs:** `docs/00-master/SYSTEM_ARCHITECTURE.md`, “7. Request flows and transactional boundaries”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “5. Technical boundaries”, “9. Server operations and API contracts”; `docs/00-master/ROLES_PERMISSIONS.md`, “9. Authentication and authorization sequence”.

**Historical source conflict/missing requirement (resolved only as stated below):** Server actions versus handlers, audit transaction boundaries, duplicate retry behavior and complete archive/restore/team operation contracts are unspecified. Authorization diagrams place audit after transaction execution without consistently saying it is atomic. Framework versions and test tooling are not pinned.

**Historical alternatives (not blanket-approved):** (A) Server actions for staff mutations plus server-side reads/domain services; (B) route handlers for all CRUD; (C) duplicate both interfaces.

**Current disposition and rationale:** TECHNICALLY APPROVED: shared server-only domain services/validation; server actions for staff mutations, handlers for Auth callbacks/external interfaces; no duplicate CRUD APIs. Authorize again inside narrow transaction functions and commit consequential mutation+audit together. Use expected-version edit conflicts, durable retry references for invitations/grants/provisioning, DB uniqueness for units and locks for archive/restore/revocation races. No default-parent creation because DL-P1-003 forbids artificial blocks. External Auth is retryable, not a distributed DB transaction. Framework/test versions and normalization SQL are verified during setup. Later financial recognition/thresholds remain pending, not settled here.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** atomic functions, concurrency checks and reviewed constraints. **Permissions:** every entry point uses identical guards and database enforcement. **UI:** typed safe errors, saving/conflict/retry states; HTTP status conventions mapped to action outcomes. **Tests:** rollback on audit failure, duplicate retries, stale edits and consistent authorization through every callable path.

### DL-P1-016 — Design baseline and localization

**Status:** APPROVED — expressly confirmed policy only; pending subitems remain separate
**Confirmation responsibility (current approval bounds below):** Business for brand, language and provisional acceptance; technical reviewer validates accessibility and responsive behavior.

**Relevant SDDs:** `docs/00-master/DESIGN_SYSTEM.md`, “3. Visual foundations (confirmed Phase 1 tokens)”, “10. Accessibility and localization”, “14. Decisions awaiting product approval”; `docs/01-phases/PHASE_01_FOUNDATION.md`, section 4 (F09), “8. Phase 01 screens and UX contracts”.

**Historical source conflict/missing requirement (resolved only as stated below):** Palette, typeface, language, density and wordmark remain proposed; one clause says confirm before final baseline while another permits proposed defaults. No bounded provisional owner acceptance is recorded.

**Historical alternatives (not blanket-approved):** (A) Approve provisional existing tokens and English UI; (B) finalize a new brand before UI; (C) structural prototype pending visual decisions.

**Current disposition and rationale:** APPROVED: English-first UI with existing Design System tokens as the P1 baseline; no Urdu localization added to P1. Preserve ordinary Unicode content entry. PENDING outside confirmed scope: final wordmark/corporate redesign and unspecified visual choices. No requirement to pause local foundation work for unrelated brand decisions.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** no new localization schema. **Permissions:** only implemented authorized navigation; no future-module placeholders. **UI:** central tokens and documented provisional styling. **Tests:** keyboard/contrast/forms and visual review at 375/768/1280/1440px; long names and Unicode input.

### DL-P1-017 — Phase boundaries, task dependencies and acceptance evidence

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms module timing and acceptance scope; technical reviewer corrects dependency order and test evidence.

**Relevant SDDs:** `docs/00-master/MASTER_SDD.md`, “10. Development phases and boundaries”, “11. Acceptance approach”; `docs/00-master/DATABASE_ERD.md`, “7. Phase-by-phase table delivery”, “9. Acceptance checklist before implementation”; `docs/00-master/DESIGN_SYSTEM.md`, “13. Initial screen inventory by phase”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “3. Scope”, “10. Codex implementation backlog — execute in order”, “11. Test cases (minimum acceptance suite)”, “12. Quality gates and definition of done”.

**Historical source conflict/missing requirement (resolved only as stated below):** Foundation P1-T03 expects membership/provisioning isolation before P1-T04 access/RLS/audit migrations. Fixtures appear late despite earlier security exit tests. ERD allows basic leases in P2; Master assigns leases to P6; Foundation's exclusion text says P2. Design places Property Operations in P2 while Foundation includes a basic P1 view. Master M01 includes imports, but Foundation does not define a P1 import workflow. ERD's broad checklist includes later financial tests that must not be mistaken for P1 requirements. Tracker and later phase SDDs are absent.

**Historical alternatives (not blanket-approved):** (A) Keep order and mark dependency failures as provisional; (B) reorder foundations and attach phase-specific acceptance; (C) expand P1 to satisfy all cross-module checklists.

**Current disposition and rationale:** TECHNICALLY APPROVED: dependency-correct backlog and P1 boundaries. Sequence tooling/local test workflow → reviewed tenant/hierarchy/access/RLS/audit schema and explicit synthetic fixtures → Auth/provisioning/invitations → hierarchy domain/lifecycle → delegation services → shell/CRUD/team UI → scoped counts → integrated acceptance → staging only when authorized/configured. FK dependencies require property schema before property-scoped grant/delegation FKs; no provisioning isolation gate before required schema. Keep two synthetic companies and negative tests throughout. P1 excludes residents/billing/maintenance/AI/attachments/import. Lease timing follows the current Master P6 baseline; any earlier delivery remains pending an explicit later scope decision. No later business policy is approved by technical sequencing. Tracker/evidence produced during implementation, not fabricated now.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** only P1 tables plus approved access/invitation/history mechanisms. **Permissions:** seed/test P1 roles only. **UI:** working foundation navigation and no unsupported module links. **Tests:** early two-company fixtures, mixed-role scopes, revocation, invitations, archive/restore, atomic audit, counts and core E2E, with evidence tied to each gate.

### DL-P1-018 — Specification precedence and approval traceability

**Status:** TECHNICALLY APPROVED — accepted mechanism only; pending policy subitems are not approved
**Confirmation responsibility (current approval bounds below):** Mixed. Owner confirms governance and approval authority; technical reviewer maintains references without silently changing requirements.

**Relevant SDDs:** `AGENTS.md`, “2. Source-of-truth documents and precedence”; `docs/00-master/MASTER_SDD.md`, “13. Supporting documents and source hierarchy”, “14. First implementation milestone”; `docs/00-master/DATABASE_ERD.md`, “1. Purpose and boundaries”, “10. Engineering handoff”; `docs/01-phases/PHASE_01_FOUNDATION.md`, “2. Mandatory reference documents and precedence”, “14. Notes on open items and source fidelity”.

**Historical source conflict/missing requirement (resolved only as stated below):** AGENTS explicitly elevates approved decision-log entries; Master precedence omits that tier. Existing documents describe already-created documents as future work. ERD's exclusion paragraph contains an exception for a future founder scope revision, contrary to the user's current permanent exclusions. Foundation's closing note broadly suggests explicit approval for migrations, while AGENTS distinguishes reviewed migrations from separately approved production actions. No approval evidence is recorded for draft baseline decisions.

**Historical alternatives (not blanket-approved):** (A) Keep divergent precedence and resolve case by case; (B) synchronize one governance rule after explicit approval; (C) treat recommendations as approvals (invalid under the task).

**Current disposition and rationale:** TECHNICALLY APPROVED: consistent precedence and traceability following AGENTS: latest explicit founder instruction → approved log entries within approval bounds → Master → approved bounded phase → specialized technical spec. Proposals/pending subitems cannot override approved requirements. This founder documentation instruction supplies approval evidence for the exact confirmed policies and technical directions, not every historical option or unresolved default. Preserve permanent sales exclusions with no exception; correct stale handoff references and distinguish schema review, local execution and separately approved production operations. No code/migration/deployment or external infrastructure authorization is inferred.

**Approval trace:** Founder instruction, 2026-10-27, section A for confirmed policies or section B for accepted technical directions; section C preserves pending subitems.

**Original proposal impact (historical; current disposition and synchronized SDDs govern):** **Database:** no immediate migration; future migrations trace approved requirements. **Permissions:** no implicit support/admin access from governance text. **UI:** no new features or scope from stale examples. **Tests:** review traceability from decision to specification, migration, guard and acceptance evidence; preserve permanent scope exclusions.

## 4. Pending policy and technical setup register

Each row is **PENDING**, not an implied approval. These gates limit dependent activation/completion; they do not prevent unrelated local synthetic-data development. Review before the corresponding operation, not necessarily before all P1 work.

| Pending ID | Related decision | Unspecified choice | Affected gate |
|---|---|---|---|
| P01 | DL-P1-001 | Pilot building identity, unit count and current workflow | Pilot acceptance |
| P02 | DL-P1-002 | Named provisioning operator, verification/recovery authority, final-admin removal/recovery policy | Affected live onboarding/recovery |
| P03 | DL-P1-004/005 | Detailed operational role defaults, actual delegated staff role/permission ceilings, multi-company staff eligibility | Actual grants/activation; synthetic explicit fixtures permitted |
| P04 | DL-P1-008 | Login mechanism and verified provider configuration; expiry/resend/rate-limit/session values (technical setup) | Auth-flow enablement; no public signup regardless of method |
| P05 | DL-P1-009/011 | Audit read audience/fields and retention; no purge or implicit disclosure | Audit read/retention operations and live-data readiness |
| P06 | DL-P1-011 | Resident-sensitive-data purposes, sharing/unmasking, retention and any support-access procedure | Before P2 collection/disclosure; no routine support access |
| P07 | DL-P1-012 | Attachment categories, size/type limits, malware/quarantine, sharing and retention | Later attachment enablement; none in P1 |
| P08 | DL-P1-013 | Mandatory address fields, unit-type/area catalogs, field lengths, property-name uniqueness and timezone default | Dependent forms/configuration; unit uniqueness itself is approved |
| P09 | DL-P1-014 | Hosting region, residency, budget, plan/capability verification, recovery targets, backup/log/data retention and incident owner | Affected infrastructure/staging/live-data acceptance; no external/paid provisioning authorized |
| P10 | DL-P1-016 | Final wordmark/corporate redesign and other visual sign-off outside existing tokens | Final branding, not local foundation |
| P11 | DL-P1-007/017 | Later module-dependent archive eligibility, lease timing change from current P6 baseline, other later business policy | Before corresponding later phase; no expansion of P1 |
| P12 | DL-P1-006/013/015 | Reviewed policy/helper/function SQL, DB/application Unicode normalization parity, pinned compatible runtime/test tooling (technical verification) | Corresponding migration/code review and tests; not implementation evidence |

## 5. Later-phase gates retained without inventing policy

The following are not P1 implementation decisions and are not resolved by this register. They remain documented owner/technical gates before their respective phase. No amounts, legal terms, approval thresholds, provider commitments or operational SLAs are selected here.

| Gate | Source | Required later clarification |
|---|---|---|
| Residents/P2 | Master section 12 D03/D04; ERD section 8 | Required personal data, identity retention, co-ownership shares, shared occupancy, primary contacts and conflicting date ranges |
| Billing/P3 | Master M03 and D05/D06/D10; Architecture sections 7.3/7.4; ERD section 3.3; Roles section 8; Design section 8.2 | Verified versus posted collection recognition; payer/rate/exemption/late-fee rules; invoice grouping/idempotency; receipt numbering; allocation concurrency/overpayment; refunds/credits and separation of duties |
| Maintenance/P4 | Master D07/D11; Roles section 14 | SLAs, worker eligibility/acknowledgment, emergency handoff, disputed closure and optional worker access |
| WhatsApp/P5 | Master D08; Architecture section 8; Roles section 10 | Official provider, durable jobs, languages/consent/templates, sender verification and deterministic AI action allowlist |
| Operations/P6 | Master D09/D10; ERD sections 3.5/8 | Lease/legal templates, signatories, deposits/damages, parking policy, expenses and optional double-entry accounting |

## 6. Approval checklist and next action

- [x] Seven exact founder policies and eleven bounded technical directions traced to explicit instruction; historical alternatives are not blanket-approved.
- [ ] Technical reviewer confirms Technical/Mixed mechanisms and any remaining parameters before affected implementation.
- [x] Each disposition records current choice, bounded pending subitems and founder/date/source trace.
- [x] Current task authorizes synchronization of the existing listed instruction/SDD files only. Tracker creation/evidence remains an implementation follow-up; no fabricated status.
- [ ] Reviewed schema, permission and acceptance specifications precede application implementation.
- [ ] Production migration, deployment, resident messaging and payment-affecting actions retain separate explicit approval requirements.

**Approval record:** Founder instruction dated 2026-10-27, cited in section 1. DL-P1-001/003/004/007/008/013/016 are APPROVED for their exact confirmed policies. DL-P1-002/005/006/009/010/011/012/014/015/017/018 mechanisms are TECHNICALLY APPROVED; unresolved policy subitems remain PENDING. This task synchronizes existing documentation only and stops before implementation.

## 7. Founder database-provider revision — 2026-10-27

### DL-P1-019 — Neon PostgreSQL replaces Supabase PostgreSQL

**Status: APPROVED — database-provider policy only.** Evidence: latest founder message in this chat, headed “FOUNDER ARCHITECTURE CHANGE”, explicitly selects Neon PostgreSQL and excludes Docker/local Supabase. This supersedes database-provider-specific portions of DL-P1-006/014/017 and the earlier P1-T02 local stack plan. All unrelated approvals, scopes, archive rules, delegation limits, audit and PostgreSQL RLS objectives remain unchanged. It does not authorize external infrastructure creation, costs, Auth/Storage selection or remote writes.

Sources: Master section 8; Architecture sections 2/4/13; ERD sections 1/3; Roles section 9; Foundation section 10. Use Drizzle ORM + Drizzle Kit with pg in the Node runtime as the P1-T02 technical recommendation/prepared tooling. Pooled DATABASE_URL is application-only; direct DATABASE_URL_DIRECT is migration-only with separate privileges. First remote schema write requires a verified dedicated disposable development database/branch and explicit approval. No project or branch was created by this change.

### DL-P1-020 — Authentication provider and external identity mapping

**Status: APPROVED — provider selection and invitation-only boundary, 2026-10-28.** Approval evidence: founder P1-T03B instruction expressly selects self-managed Better Auth with existing Next.js, Drizzle and Neon. Public signup and implicit account creation must be disabled. Property Managers delegate only explicitly authorized property-scoped access, never company-wide administration. This supersedes the earlier managed-OIDC recommendation for provider choice only; all unrelated approvals remain unchanged. Historical alternatives were Supabase Auth, Neon Auth/managed OIDC and Auth.js with a selected provider; none is the selected provider now.

Consequences: internal UUID profiles map immutable Better Auth subject IDs, with an explicit issuer and unique binding; no Supabase identity helpers. Fresh session verification precedes DB context signing; unverified email never establishes identity. P1-T03B permits offline Auth/business schema and migration preparation, not Neon writes or enabled Auth endpoints. No default roles, grants or delegation ceilings are approved by provider selection. Acceptance: no public/implicit signup; verified intended recipient only; replay/revoked inviter/session/property grant deny.

**Remaining PENDING:** login mechanism, email delivery/verification/recovery settings, trusted origins, session/invitation expiry and rate limits, first-admin/recovery authority; DL-P1-022 verifier/key custody/rotation/revocation contract. Technical preparation pins Better Auth/Drizzle adapter 1.7.14 and checks core schema metadata offline; live adapter permissions, configuration and future plugin/schema changes still require review. Provider approval does not approve pending values, create credentials, authorize Package B or any schema migration, or activate application database access. See security/phase1-auth-schema-preparation.md for the bounded preparation design.

### DL-P1-021 — Private file storage provider

**Status: PROPOSED — NOT APPROVED.** Founder choice required before later attachment integration: private S3-compatible storage (recommended for portability), separately retained Supabase Storage, or another reviewed managed object store. Verify region/cost/retention/recovery and operational burden first. Neon PostgreSQL is not object storage.

Consequences: deferred tenant-consistent document metadata, private ACLs, server-only credentials, freshly authorized server streaming for each preview/range/download, no public/reusable bearer URL or shared caching. No P1 attachments/buckets/SDK. Acceptance: copied endpoint without session, revoked access and foreign-company object requests deny. Existing pending attachment handling/retention decisions remain pending.

### DL-P1-022 — Drizzle transactions and trusted RLS identity bridge

**Status: PROPOSED — NOT APPROVED security implementation; local tooling prepared under this task.** Technical review required, dependent on DL-P1-020; not a founder business-default decision. Architecture section 4 specifies the candidate: pg interactive transactions, verified external identity mapped to internal UUID, short-lived signed context verified inside PostgreSQL, current DB membership/scoped-permission checks, non-owner NOBYPASSRLS runtime role, ENABLE/FORCE RLS and separate migration owner. Raw client company IDs and unsigned GUCs cannot establish authority. Candidate HMAC/pgcrypto verifier requires extension capability verification, protected keys, rotation/replay design and reviewed fail-closed SQL; provider-verified JWT DB integration is an alternative only if actual Neon/provider support is verified. No verifier or context setter is implemented here.

Database impact: protected verifier/helpers and roles/RLS in reviewed P1-T03 SQL, no ordinary grant/audit writes. Server impact: every business operation stays on one transaction handle; no state leaks through pooled connections. UI: no secrets/context signing; selectors are untrusted requests. Tests must deny forged context, raw SET spoofing, owner/bypass-role usage, missing identity, cross-company/property requests and stale permissions; rollback/reuse must clear context. No generic privileged gateway is accepted. Business integration remains disabled until the design and negative tests pass.

**P1-T03B clarification, 2026-10-28:** Better Auth provider selection under DL-P1-020 is now approved; this security mechanism is still PROPOSED — NOT APPROVED. Signature/MAC verification, canonical payload, trusted session projection, nonce/transaction binding, expiry/skew, key storage/custody/rotation, helper/Auth role grants, lock ordering and concurrent revocation tests remain explicit review gates. Prepared migrations enable/force RLS with no permissive policies or keys. Offline schema tests do not approve or prove the live identity bridge.


## Phase 3 financial policy register — PROPOSED / NOT APPROVED

Local implementation does not approve financial business policies. Pending founder
choices: payer liability, numbering/legal receipt format, tax, late penalties/grace,
refunds/credits/write-offs, excess funds, backdated corrections, reference identity,
verification evidence per method, finance/PII/export audiences, approval/delegation
ceilings and charge/due-date/proration/rounding policies. Demo rules use exact minor
units, explicit drafts/issuance, separate verifier, exact allocations and retained
full reversals as conservative test fixtures. UUID DEMO numbers are not legal
numbering decisions. No role defaults, live permission or financial activation
has been approved by this task. See Phase 3 draft SDD for blocked workflows.
