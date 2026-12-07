# Elarion Building Management Platform — Phase 01 Foundation SDD

**Document:** `docs/01-phases/PHASE_01_FOUNDATION.md`
**Status:** Synchronized Phase 1 policy/technical baseline; pending business details explicitly gated — NOT permission to deploy
**Version:** 0.2
**Date:** 2026-10-27
**Owner:** Solo developer, assisted by Codex
**Scope:** Occupied-building operations only; apartment development/sales is permanently out of scope.

## 1. Objective and completion demonstration

Build the smallest secure foundation for a multi-company-safe SaaS, onboarding one company initially. A Company Admin signs in, creates a building, optionally creates real blocks, creates mandatory floors, registers building-unique units, assigns a manager and sees authorized active totals. Floors belong directly to the building and may reference a real block; units require a valid floor. Never create artificial/default blocks. Company Admins manage company-wide membership/roles/access; managers may invite/grant only under explicit building delegation and ceilings. No manager provisioning, company-admin/company-wide grants, self-escalation, onward delegation or unrelated-site access changes.

**End-to-end demo:** Admin login → create building → exercise both blockless floors and real-block floors → register normalized building-unique units → invite/assign manager → verify scoped counts/access → explicitly delegate allowed property invitation/grant → manager invites allowed recipient → secure single-use acceptance → deny every ceiling/company/self/unrelated-property escalation. Use two synthetic companies for isolation despite one live pilot.

**No artificial “occupied/vacant” metrics from seeded residents:** Phase 02 introduces the occupancy source of truth. Phase 01 dashboard shows *registered units* and other metrics actually supported by Phase 01 data.

## 2. Mandatory reference documents and precedence

Read these before implementation:

1. `docs/00-master/MASTER_SDD.md` — approved-in-principle building-management scope and phase boundaries.
2. `docs/00-master/SYSTEM_ARCHITECTURE.md` — full-stack application, authorization boundaries and environment strategy.
3. `docs/00-master/DATABASE_ERD.md` — logical data model and invariants.
4. `docs/00-master/ROLES_PERMISSIONS.md` — role/property access and separation of duties.
5. `docs/00-master/DESIGN_SYSTEM.md` — layout, controls, responsive UI and accessibility.
6. `docs/02-management/DECISION_LOG.md` — approval evidence and explicitly pending subitems.
7. Root `AGENTS.md` — implementation instructions.

**Rule:** An explicit founder scope decision overrides earlier blueprint material. If these files conflict, document the conflict and suspend only the affected task until resolved. Do not invent the answer.

**Precedence:** latest explicit founder instruction > approved Decision Log entries within their approval bounds > Master SDD > approved bounded phase specification > specialized technical specification. Pending subitems do not inherit approval from a parent decision. This document does not certify implementation.

## 3. Scope

### Included

- Next.js App Router + TypeScript project bootstrap, quality scripts, environment validation and Git workflow.
- Neon PostgreSQL and Drizzle migration infrastructure; Auth provider pending using company-controlled environments.
- Company boundary, minimal profiles, effective-dated scoped roles, derived property access, explicit manager delegation ceilings and atomic audit.
- Minimum company provisioning mechanism, documented and secured (see decisions section).
- Building, optional real block/tower, mandatory floor and unit CRUD with building-wide normalized active-unit uniqueness and archive/restore conflict handling.
- Login/logout/reset and verified-recipient, single-use invitations; no public signup. Company Admin invitations and bounded delegated-manager property invitations only.
- Shared authenticated application shell, responsive sidebar, top navigation and authorized property selector.
- Basic **Executive** and **Property Operations** views using live records (not fake KPIs).
- Server-side checks + database RLS policies where applicable, append-only audit events for privileged changes.
- Synthetic development/test fixtures, authorized staging acceptance and technical documentation. No external provisioning/deployment is authorized by this SDD update.

### Explicitly excluded from Phase 01

- Owners/tenants/resident profile registration, occupancy history and move-in/out (Phase 02); leases follow the current Master P6 baseline unless a later explicit scope decision changes their timing.
- Monthly charges, invoices, payment verification, receipts, accounting (Phase 03 or 06 as specified).
- Maintenance tickets, staff/vendor dispatch, AI, WhatsApp, automation (Phases 04–05).
- Complaints, furnished assets/handover, parking, advanced reports and mobile worker portal (Phase 06).
- Attachments/upload UI/document tables, spreadsheet import and resident-sensitive data collection. No later feature is pulled into P1 to satisfy a cross-module checklist.
- **Permanent exclusions:** apartment sales, buyer lead pipeline, booking files, sale installments, sale allocation/deallocation, sale transfers, merge files, sales dashboard and developer ERP.

## 4. Decision state and bounded pending requirements

| Source | Confirmed / technically accepted | Pending subitem and bounded gate |
|---|---|---|
| F01 / DL-P1-001 | APPROVED: one pilot company, multi-company-safe SaaS; server/database isolation | Pilot identity/scale/workflow before pilot acceptance |
| F02 / DL-P1-003 | APPROVED: optional real blocks, mandatory building floors, mandatory unit floor; no default blocks | None for hierarchy policy; reviewed SQL still required |
| F03 / DL-P1-002 | TECHNICALLY APPROVED: restricted verified/idempotent provisioning | Actual operator/recovery authority and final-admin recovery policy before live onboarding; no assumed support access |
| F04 / DL-P1-004/008 | APPROVED: company administration, bounded manager delegation, no public signup and secure invitations | Detailed role defaults, actual ceiling values and multi-company staff eligibility before corresponding grants; synthetic explicit fixtures permitted |
| F05 / DL-P1-007 | APPROVED: soft archive, preserved history, identifier reuse, restore conflicts and hierarchy integrity | Future module-specific dependency rules before those modules ship |
| F06 / DL-P1-006/009/015 | TECHNICALLY APPROVED: authenticated RLS + server guards, bounded transactional writes/audit, temporal grants/revocation | Auth/library/policy SQL details verified during implementation, not production permission |
| F07 / DL-P1-013 | APPROVED: normalized active unit numbers unique across entire building | Address/type/area catalogs, lengths and timezone default before forms/config depending on them; no invented business values |
| F08 / DL-P1-014 | TECHNICALLY APPROVED: isolated dev/staging/prod configuration | Region/residency/budget/recovery/retention/incident owner before affected infrastructure/live-data use; no deployment or paid provisioning authorization |
| F09 / DL-P1-016 | APPROVED: existing tokens, English-first, no Urdu localization in P1 | Unspecified final wordmark/other visual sign-off remains separate |

Keep approval evidence, rationale and pending subitems in `docs/02-management/DECISION_LOG.md`. Pending policy blocks only dependent operations, not unrelated local development with fake data. Never convert pending defaults into live permissions. Audit visibility/retention and later sensitive-data/attachment policy remain pending.

## 5. Technical boundaries

**Preferred architecture:** One Next.js App Router TypeScript codebase, with server-only domain functions for business operations, Neon PostgreSQL with Drizzle for data; authentication and private file-storage providers pending (DL-P1-020/021). No separate NestJS app, Redis service, background worker or WhatsApp integration in Phase 01.

- Browser/client components are presentation only. Never connect browser code with privileged provider/database keys.
- Authorization is checked **on every server-side data access**, based on authenticated user, active company membership, permission and property scope.
- RLS is enabled and tested for business tables. If server-side privileged DB access is used, it must go through audited, explicit authorization guards and never become a generic unrestricted gateway.
- Use migrations as the sole reviewed schema-change source; separate schema changes from production data changes.
- Use the **same** validation rules for browser usability and authoritative server validation; errors must be actionable, without leaking private records.
- Staff mutations use server actions calling shared server-only domain services; route handlers serve callbacks/external interfaces. Avoid redundant CRUD endpoints.

## 6. Proposed data entities for Phase 01

Final types, keys and RLS SQL belong to reviewed migrations; this table gives the required domain shape.

| Entity | Required core fields | Invariants |
|---|---|---|
| `companies` | `id`, `name`, `status`, `timezone`, timestamps | UUID key, immutable company identity; timezone default only once approved |
| `profiles` | `id` (application UUID), external issuer/subject mapping, `display_name`, `email`, `status` | Linked to provider-neutral external identity mapping (issuer + subject) |
| `company_memberships` | `id`, `company_id`, `user_id`, `status` | Company-scoped identity; unique company/user pair per current policy |
| `roles` | `id`, `company_id`, `name`, `is_system`, `version` | Company-scoped reviewed templates; manager cannot redefine them; detailed defaults pending |
| `permissions` | `id`, `key`, `description` | Canonical permission keys |
| `role_permissions` | `role_id`, `permission_id` | Unique grant pair |
| `membership_roles` | `id`, `company_id`, `membership_id`, `role_id`, `scope_type`, nullable `property_id`, effective/revoked dates, grant actor | Role and property valid for membership company; each permission retains grant scope; immutable history |
| `properties` | `id`, `company_id`, `name`, `address`, `status`, timestamps | No cross-company parent links |
| `blocks` | `id`, `company_id`, `property_id`, `name`, normalized name, lifecycle metadata | Optional real blocks; no artificial/default records |
| `floors` | `id`, `company_id`, `property_id`, nullable `block_id`, `label`, normalized label, `level_number`, lifecycle metadata | Mandatory building; block if present matches building/company; active label unique within block or building's no-block group |
| `units` | `id`, `company_id`, `property_id`, `floor_id`, `unit_number`, `unit_number_key`, `unit_type`, `area`, `area_unit`, `status`, `version`, lifecycle metadata | Mandatory same-building floor; derive block; normalized number unique building-wide WHERE archived_at IS NULL |
| `property_access` (derived) | `company_id`, `membership_id`, `property_id` | Derived scoped access, not independent writable grants |
| `delegation_authorities` and ceiling joins | actor membership, company/property, permitted role IDs/permission keys, effective/revoked dates, issuer | Issued by Company Admin; property.access.delegate paired with explicit ceiling; non-delegable |
| `invitations` / `invitation_grants` | verified recipient reference, inviter, expiry/status/consumption, intended scoped grants, dedupe key | Pending intent grants no access; reauthorize on single-use acceptance |
| `provisioning_requests` | operator/recipient/company references, dedupe key, state | Restricted bootstrap and safe retry; external Auth not transactionally coupled |
| `audit_events` | company or explicit provisioning context, optional property, actor_type/actor_id, action/entity, occurred_at, minimized before/after references/metadata | Written atomically; ordinary roles cannot edit/delete/fabricate events; read audience/retention pending |

**Note:** ERD's `units.status` must not be treated as an occupancy flag in Phase 01. Distinguish lifecycle/archival status from occupancy status, which is calculated from active occupancy records in Phase 02.

### Constraints and transaction rules

- Foreign keys must prevent inconsistent hierarchy (`company_id`, `property_id`, `block_id`, `floor_id` relationships). Avoid relying on UI selectors alone.
- Enforce building-wide active unit-number uniqueness at the database boundary, including different floors/blocks. Preserve display identifiers; normalization v1 trims outer whitespace, uses Unicode NFC and deterministic case-insensitive canonicalization. Verify exact database/application algorithm parity in migration tests. Blocks/floor labels use ERD scopes; property-name uniqueness and remaining field business choices stay pending.
- Do not create implicit cascades that destroy financial or resident history in later phases.
- Archive operations record actor/time/reason and preserve referenced history. Reject parent archive with active descendants and child writes under inactive ancestors. Restore top-down, rejecting identifier conflicts; never cascade activation or revive revoked grants. Future operational-reference restrictions require the relevant module policy.
- Concurrent unit-creation requests using the same identifier: at most one succeeds; the other receives a safe conflict error.
- Event instants use timestamptz; true business calendar dates use date. Business timezone default remains pending; never infer it from server timezone.
- Mutation, grant/invitation consumption and required audit are atomic transaction-function operations. Use expected-version edits, idempotent retry references and locks for lifecycle/revocation races. Direct database calls enforce the same guards.

## 7. Role/permission implementation

### Phase 01 supported actors

| Actor | Scope | Minimum actions |
|---|---|---|
| Company Super Admin | Own company; explicit company administration authority | Manage company memberships, roles/access and delegation; foundation master-data/dashboard grants explicitly configured; audit reads await audience policy |
| Property Manager | Assigned properties only | Only explicit operation grants; restricted invite/grant/revoke requires property.access.delegate AND current building-specific role/permission ceilings; no company privileges/self-escalation/provisioning |
| Company provisioning operator | Provisioning only | Create company and first authorized admin through protected flow, no routine access to resident/customer data |
| Other invited roles | Per granted permissions | Login and denied-by-default behavior; no unnecessary operational workspaces yet |

**Canonical catalog v1:** `property.read/create/update/archive/restore`, `unit.read/create/update/archive/restore`, `company.members.read/invite/manage`, `company.roles.manage`, `property.access.manage`, `property.access.delegate`, `audit.read`, `dashboard.executive.read`, `dashboard.property.read`. Slash notation expands to dotted keys. Use the explicit operation mapping in ROLES_PERMISSIONS section 4.1, not aliases or role-name checks. Unknown keys deny; detailed default assignments and actual manager ceilings remain pending, not implicitly approved by the catalog.

- Authorization must apply to server actions, APIs, SQL policies, exports, file access and deep links.
- A denied request returns 403 or a deliberate privacy-preserving 404 without exposing sensitive metadata.
- Membership suspension and access revocation must invalidate future application authorization decisions immediately, even if a browser session remains open.
- Role grants cannot be changed by a user without authorization, and never by changing client JSON.
- Managers require both an active per-building delegation record and property.access.delegate. Target role must be ceiling-allowed and every permission must be within ceiling AND actor's current site authority. Reject company/admin/delegation roles, self-targeting, unrelated-property changes, role-template edits and suspended-membership reactivation. Recheck inviter authority/current role contents at acceptance. Company Admin alone issues delegation; managers cannot delegate delegation.

## 8. Phase 01 screens and UX contracts

| Route (proposed) | Main UI | Role/behavior |
|---|---|---|
| `/login` | Email/password or approved Auth login flow | Clear auth errors; avoid account enumeration |
| `/forgot-password` | Reset email submission | Generic confirmation message; secure tokens |
| `/dashboard` | Executive overview | Explicit executive + underlying read grants; active authorized building/unit totals only; recent audit events only after audience policy approval |
| `/properties` | Property list, search, status filter | Company-scoped and permission-aware |
| `/properties/new` | Create property form | Authorized users only |
| `/properties/[id]` | Property details; blocks, floors, units navigation | Access guarded to company/property |
| `/properties/[id]/units` | Unit list, filters, create/edit controls | Property-restricted |
| `/team` | Company membership/invitations, role/access and delegation administration | Company Admin company scope; minimal authorized profile projection |
| `/properties/[id]/team` | Restricted property invitations and permitted grants | Explicitly delegated manager only within current building/ceiling; no company-wide directory or controls |
| `/accept-invitation` | Verified-recipient single-use acceptance/callback | Revalidate invitation/inviter/ceiling; no public signup; safe expiry/replay/denial states |
| `/my-properties` | Assigned building list + basic overview | Property Manager only |
| `/unauthorized` | Clear denied state | No confidential resource details |

Actual route organization can differ if approved; permissions and behavior cannot.

### Required form data

- **Property:** name, address or location fields (per F07), status. Show company implicitly from authenticated membership; never accept arbitrary trusted company ID from client.
- **Block/Tower:** optional real block in building context; name required only when creating a block. No default block.
- **Floor:** mandatory building, optional same-building block, required label and optional ordered level number. Support Ground/1/B1 as label text; normalization scope follows ERD.
- **Unit:** mandatory same-building floor; derive optional block, building-wide unique normalized number, type and optional area + unit. Area/type catalogs, address requirements and field limits remain pending before dependent forms. No resident/sale/booking status.
- **Membership assignment:** existing/invited user, allowed role(s) and authorized properties; changes should create audit events.
- **Delegated invitation:** exact authorized building and ceiling-allowed role; never accept trusted company, actor, ceiling or arbitrary permission set from client JSON. Minimal target resolution must not enumerate unrelated accounts.

### Shared UI shell

- Responsive sidebar and top bar, active navigation state, logout, user/company identity and property selector.
- Loading, empty, error, validation, conflict and permission-denied states on every relevant list/form.
- All dashboard tiles link to the exact authorized filtered list; no clickable dead ends.
- Use design tokens/components from `DESIGN_SYSTEM.md`, keyboard focus visibility and semantic form labels.
- Display last-refreshed or loading state; do not claim data is live if cached beyond the chosen freshness policy.

## 9. Server operations and API contracts

Use server actions for staff mutations and shared server-only domain services; route handlers serve Auth callbacks/external interfaces. Below are *logical operations*, not a mandate to expose duplicate public REST endpoints.

| Operation | Input | Output / side effects | Guard |
|---|---|---|---|
| `createProperty` | validated property data | property ID, audit event | company-scope `property.create` for active membership |
| `listProperties` | pagination/filters | permitted properties only | `property.read`, company & property scope |
| `updateProperty` | ID + permitted changes | updated record, audit | `property.update` + same property |
| `createBlock` / `createFloor` | parent IDs + names/labels | linked record, audit | property edit permission |
| `createUnit` | parent IDs + number/type/area | unit ID, audit | `unit.create` + consistent parent hierarchy |
| `listUnits` | property ID + filters | permitted units, count | `unit.read` + property access |
| `archiveEntity` / `restoreEntity` | entity ID, expected version, reason where required | atomic lifecycle change/audit; conflict safe | corresponding archive/restore key + site scope + hierarchy checks |
| `assignPropertyAccess` | membership, property, role, grant/revoke intent | scoped grant change + audit | company-scope property.access.manage OR property.access.delegate + explicit ceiling/current own permissions; manager no self/admin/unrelated changes |
| `manageDelegation` | target manager, building, explicit ceiling | delegation issue/revoke + audit | company-scope property.access.manage; no onward delegation |
| `inviteMember` / `acceptInvitation` | recipient/intended grant or verified acceptance | durable intent; one membership/scoped grant/audit on valid acceptance | company.members.invite OR bounded property.access.delegate; acceptance rechecks current inviter/delegation/role contents |
| `getOverview` | selected accessible property/company | distinct active building/unit counts and as-of time | executive/property dashboard key intersected with underlying property.read/unit.read |

**Server output conventions:** typed success data, safe validation detail (400/422), unauthenticated (401), forbidden (403), not found (404), conflict (409), generic server errors (500). Use safe structured logging; never send SQL traces or secret tokens to client.

**No orphan parent creation:** Creating a unit in an inaccessible block/floor must fail even if the caller supplies a valid-looking identifier.

P1 overview counts: active building IDs in authorized selection; non-archived unit IDs under active building/floor/optional block ancestors with unit.read. Join grants without double-counting. Label “Registered active units”; omit block KPI and unsupported occupancy/finance/ticket metrics. Refresh on navigation/manual refresh/committed mutation, with no cross-user/company protected cache. Links use the identical scope/filter. Audit output is not enabled until audience policy is explicit.

Server actions handle staff mutations and shared server-only services handle business rules; route handlers handle Auth callbacks/external interfaces. Narrow transaction functions recheck authorization, write mutation+audit together, and constrain privileged execution. External Auth work uses durable intent/retry rather than fictitious distributed transactions. Login mechanism/invitation expiry/rate limits are technical setup parameters to verify before enabling that flow.

## 10. Codex implementation backlog — execute in order

| Task | Scope | Evidence / exit test |
|---|---|---|
| P1-T01 | Bootstrap Next.js, TS, Tailwind/shadcn, lint, format, test scripts, `.env.example`, `.gitignore` | App boots locally; CI checks run |
| P1-T02 | Neon-compatible server-only Drizzle tooling, safe config and synthetic fixture plan; verified disposable development branch/database when separately authorized | Offline checks first; no Docker/Supabase CLI; remote connectivity/rebuild evidence pending verified target and explicit first schema-write approval |
| P1-T03 | Reviewed schema batch: companies/profiles/memberships, hierarchy constraints, versioned permissions, scoped grants/delegation/invitation/provisioning intents and audit; matching RLS/functions | FK dependencies valid; schema resets in disposable tests only; database policies fail closed |
| P1-T04 | Auth server context/login/logout/reset/callbacks, typed guards and minimal profiles | Anonymous/suspended users denied; no public signup; normal authenticated RLS context, no service gateway |
| P1-T05 | Restricted idempotent bootstrap and Company-Admin invitation activation with synthetic operator/admin fixtures; manager acceptance follows P1-T07 | Two test companies isolated; retries/recipient/replay/partial Auth failures safe |
| P1-T06 | Hierarchy CRUD/archive/restore transactional services, shared validation and concurrency tests | Blockless/real-block floors valid; building-wide duplicates, inconsistent parents and restore races rejected |
| P1-T07 | Scoped grant/revocation/delegation and secure invitation domain services | All DEL negative tests and atomic audit pass under direct DB/API calls |
| P1-T08 | Shared shell, scoped selector and building/block/floor/unit CRUD/lifecycle screens | Real local DB E2E, responsive/keyboard/error states; no unsupported links |
| P1-T09 | Company team and restricted delegated-property team/acceptance UI | Company Admin and delegated manager scenarios obey exact scope/ceiling; no directory leak |
| P1-T10 | Executive/Property active-only counts, refresh and drill-down | Reconciles to authorized persisted records, no unsupported KPIs |
| P1-T11 | Integrated security/concurrency/UX QA and documentation/tracker evidence | Two-company + assignment + delegation + invitation + lifecycle suite green; unresolved policies accurately gated |
| P1-T12 | Approved staging preview/recovery verification and review; release artifacts only when authorized | Staging evidence and no secrets; absent hosting approval means this gate pending, no deployment inferred |

**Solo-developer rule:** One active feature branch/task at a time by default. Require a green test run and manual review before moving to the next task. Avoid concurrent schema-generating Codex tasks.

## 11. Test cases (minimum acceptance suite)

| ID | Scenario | Expected |
|---|---|---|
| AUTH-01 | Anonymous opens `/dashboard` | Redirect/401 with no protected data |
| AUTH-02 | Suspended member uses active session | Future protected requests denied |
| TEN-01 | Company A requests Company B property via direct URL | Denied; no record leakage |
| TEN-02 | Company A uses Company B property ID in createUnit request | Denied; no write |
| TEN-03 | Company A exports/list queries with forged company ID | Denied/ignored; no leak |
| PROP-01 | Create building → floor with no block → unit, then real block → floor → another unit | Both valid; mandatory unit floors; no artificial blocks |
| PROP-02 | Cross-building/company floor or mismatched optional block; unit without floor | Rejected, no partial record |
| PROP-03 | Concurrent normalized duplicate unit numbers across floors/blocks of one building | Exactly one succeeds; display values preserved |
| PROP-04 | Identical normalized unit number in different authorized buildings | Allowed; same building across different blocks/floors is rejected |
| PROP-05 | Unauthorized manager tries to edit unit | Forbidden |
| ROLE-01 | Manager accesses assigned property | Only explicit operation grants allowed; no implicit edits/delegation from role title |
| ROLE-02 | Manager accesses unassigned property in same company | Denied |
| ROLE-03 | User changes role/property scope in request payload | No privilege escalation |
| AUD-01 | Authorized add/edit/archive records | Immutable audit event with actor/entity/time |
| DASH-01 | Add 3 units, refresh overview | Correct real count, no fabricated occupancy figures |
| SEC-01 | Client bundle/environment inspect | No service role secrets or private credentials |
| UX-01 | Mobile and keyboard navigation | Forms and tables usable, focus/error states visible |
| OPS-01 | Failed migration / staging deploy | Recoverable with documented procedure |
| HIER-01 | Duplicate floor label in building no-block group; same label in separate real blocks | No-block duplicate rejected; distinct real-block labels allowed |
| LIFE-01 | Parent archive with active descendants; child create races parent archive | Rejected/serialized; no active child under archived ancestor |
| LIFE-02 | Archive unit, reuse normalized number, restore original | Reuse allowed; restore conflicts safely; histories preserved |
| LIFE-03 | Restore child with archived parent; restore parent with revoked grants | Child denied; parent restore never revives revoked/expired grants |
| DEL-01–09 | Execute delegation/acceptance suite in ROLES_PERMISSIONS section 12 | Valid scoped invite succeeds once; no self/admin/company/ceiling/unrelated/delegation escalation; revoked inviter/current broadened role denied |
| INV-01 | Recipient mismatch, expired/replayed/superseded invite; suspended target | No grant; no duplicate activation; Company Admin review for suspended member |
| AUD-02 | Force audit failure inside unit or grant mutation | Entire mutation rolls back |
| CON-01 | Two edits use same expected version; retry provisioning/invite/grant | One edit succeeds, stale edit conflicts; retries create one logical result |
| SCOPE-01 | Manager A + Finance B fixture, multiple grants, shared-profile lookup | No role multiplication, duplicate KPI or unrelated identity disclosure |
| CACHE-01 | Revoke access or switch company after cached page selection | Next server read/write/count denies former scope; no cross-company cache leak |

Automate unit + integration + RLS tests and key browser E2E paths. Seed independent test companies and users. Re-run tests after any RLS or authorization change.

## 12. Quality gates and definition of done

Phase 01 is complete only when **all** conditions are met:

1. Approved policies/technical directions are traced to the Decision Log; pending business subitems block only dependent flows. Detailed operational grants/ceilings, required form values and audit audiences are confirmed before those flows are declared complete; synthetic explicit fixtures do not imply customer policy approval.
2. Code and migrations are committed and reviewed; no credentials are committed.
3. Authentication, company membership, role checks, property scope and RLS tests pass.
4. Two isolated companies and one assigned/unassigned Property Manager scenario have been demonstrated.
5. Building → mandatory Floor → Unit works both without blocks and with optional real blocks in a real database; no default blocks.
6. Normalized building-wide unit uniqueness, hierarchy integrity, archive/reuse/restore, concurrency and atomic audit are demonstrated.
7. Dashboards show only metrics supported by the Phase 01 schema and permitted scope.
8. Screens handle empty/loading/error/forbidden states and pass basic responsive/accessibility checks.
9. Atomic audit exists for privileged entity/permission/invitation/delegation changes; fresh revocation and all delegated-manager negative tests pass. No audit read beyond explicitly approved audience.
10. Staging build is reviewed with representative non-sensitive sample data and a documented rollback/recovery process.
11. `DEVELOPMENT_TRACKER.md` and decision log reflect implemented and deferred work.
12. **No** sales/booking features or Phase 02–06 modules have been generated.

## 13. Delivery and handoff artifacts

- Running staging URL (when configured; do not fabricate one).
- Git branch/commit or release tag with passing CI checks.
- Reviewed SQL migration files and seed fixtures.
- Auth/RLS permission test report and CRUD/E2E results.
- Screen capture(s) of representative dashboard and property/unit flow.
- Updated README setup steps, environment variable names only (not values), decision log and development tracker.

## 14. Notes on open items and source fidelity

This document synchronizes explicit founder policies and accepted technical directions into bounded P1 tasks. The canonical catalog and operation guards are accepted; executable schema, provider configuration and exact form/role business defaults are not approved merely by this document. Where policy remains open, record it as PENDING and gate only affected work rather than inventing a rule.

**Synchronization evidence:** founder instructions on 2026-10-27 approve DL-P1-001/003/004/007/008/013/016 and accept the recorded technical directions. Remaining business details are PENDING. Development SQL still requires review; production migration/deployment and external infrastructure require separate explicit approval. This documentation task executes none of them.
