# Elarion Building Management Platform — Roles & Permissions

**Document ID:** EBM-ARCH-004
**Version:** 0.2 — Phase 1 synchronized permissions
**Status:** Founder-approved administration/delegation policies; technical catalog accepted; detailed defaults pending
**Repository path:** `docs/00-master/ROLES_PERMISSIONS.md`
**Scope:** Occupied residential building management only. **Permanently excluded: developer sales, buyer booking files, sales installments, sale allocation, sale transfer and merge-file workflows.**

## 1. Purpose

Define **who can see, create, modify, approve, export, and administer** data in one multi-company Building Management application. This document complements `MASTER_SDD.md`, `SYSTEM_ARCHITECTURE.md`, and `DATABASE_ERD.md`. Default roles are recommended starting templates; customers may combine jobs, but permissions must never be inferred only from job titles or a visible dashboard.

**Security rule:** Every protected read or mutation checks (1) authenticated user, (2) active company membership, (3) permitted action, (4) permitted property and record, and (5) applicable workflow state/approval policy. UI hiding is not authorization.

## 2. Identity, scope and boundaries

- **Platform:** Internal Elarion operational control plane, distinct from customer-company access. Platform operators have **no routine resident/CNIC/financial-record access**.
- **Company:** Each management firm is a separate tenant, identified by `company_id`. Never query across companies for ordinary customer users.
- **Property:** A company may manage multiple buildings (`properties`). Effective-dated role grants bind permission and scope together; `property_access` is a derived projection, not an independently writable authority source.
- **Unit and record:** A request for a building is not automatically permission to see sensitive resident identity, attached documents or payment details; permissions remain action- and record-specific.
- **User:** provider-neutral external identity mapping (issuer + subject) (`profiles`) plus active `company_memberships`; membership may have one or more roles through `membership_roles`.
- **Permission:** Stable action key defined in the `permissions` catalog, granted via `role_permissions` and checked by the server. Do not trust a client-provided `company_id` or role.
- **Default deny:** Missing, expired, suspended, unassigned, or ambiguous access results in denial. No implicit cross-company “super admin.”

## 3. Default roles and primary dashboard

| Role | Intended user | Default dashboard / channel | Access scope |
|---|---|---|---|
| Company Super Admin | Customer company owner/admin | Executive Overview | All company properties, subject to sensitive-action approval rules |
| Property Manager | Building/site manager | Property Operations | Assigned properties only |
| Finance / Collections Staff | Accountant, cashier | Finance & Collections | Assigned properties; financial permissions by job responsibility |
| Maintenance Supervisor | Facility coordinator | Maintenance Control | Assigned properties and workers/tickets |
| Maintenance Worker | Employee technician | Optional My Tasks | Only explicitly assigned tickets and necessary contact/access info |
| External Vendor | Third-party contractor | WhatsApp-first / limited work order | Only authorized work orders; no company-wide dashboard by default |
| Read-only Auditor (optional) | Internal/external reviewer | Restricted reports | Explicitly scoped read/export; sensitive data redacted unless separately authorized |
| Elarion Platform Admin (internal, optional) | SaaS operator | Platform operations | Tenant setup, subscription/integration status; not customer operations by default |

**Role composition:** Compute the union only of grants that apply to the requested company/property. Manager at A plus Finance at B does not mean Finance at A or Manager at B. Company-wide grants must be explicit; a property-scoped role cannot confer company administration. A schema capable of multiple memberships does not approve actual multi-company staff eligibility, which remains pending. Further limit grants by workflow, sensitivity and segregation of duties.

## 4. Permission vocabulary

Use explicit actions such as `read`, `create`, `update`, `approve`, `verify`, `post`, `assign`, `close`, `export`, `manage`, `override`. “Delete” for transactional/history data should normally mean **archive or void with reason**, not hard deletion.

The following cross-module vocabulary is reserved for its approved phase; it is not a P1 seed/default grant list. The P1 v1 catalog below is authoritative for foundation operations; unknown/unseeded keys deny.

```text
company.settings.manage
company.members.read
company.members.invite
company.roles.manage
property.read
property.create
property.update
property.archive
unit.read
unit.create
unit.update
person.read_basic
person.read_sensitive
person.manage
occupancy.read
occupancy.create
occupancy.end
lease.read
lease.manage
billing.rules.manage
billing.invoice.read
billing.invoice.generate
billing.invoice.void
billing.payment.record
billing.payment.verify
billing.payment.post
billing.receipt.export
finance.expense.read
finance.expense.create
finance.expense.approve
finance.journal.post
finance.reports.export
maintenance.ticket.read
maintenance.ticket.create
maintenance.ticket.assign
maintenance.ticket.update
maintenance.ticket.close
maintenance.ticket.override
maintenance.worker.manage
messaging.conversation.read
messaging.agent.pause
messaging.agent.takeover
inventory.catalog.manage
inventory.handover.create
inventory.handover.approve
inventory.inspection.record
complaint.read
complaint.manage
parking.manage
report.read
report.export
audit.read
```

Do **not** rely on broad keys alone for financial or sensitive operations. Check record ownership, amount thresholds, approval sequence and state.

### 4.1 Canonical Phase 1 catalog v1 and operation mapping

One immutable, versioned permission catalog is shared by server guards, database policy/function mappings and UI capabilities. Slash notation below expands to individual dotted keys. There are no aliases for `reports.view` or `company.membership.manage`; use the canonical operations below. P1 report exports and attachments are not enabled.

| Operation | Required permission | Additional scope/policy |
|---|---|---|
| List/detail buildings, blocks and floors | `property.read` | Active membership and applicable scoped grant |
| Create building | `property.create` | Company-scope authority; a manager delegation cannot create buildings |
| Edit building; create/edit real block or floor | `property.update` | Same-building grant; optional block, mandatory floor |
| Archive/restore building/block/floor | `property.archive` / `property.restore` | Same scope plus child/ancestor/conflict checks |
| List/detail units | `unit.read` | Same-building scope |
| Create/edit/archive/restore unit | `unit.create/update/archive/restore` | Same-building scope plus validated parents/building-wide normalized uniqueness |
| Company team read, invite, membership lifecycle | `company.members.read/invite/manage` | Company scope, Company Admin; management does not mean arbitrary unmasking |
| Assign company roles or manage role templates | `company.roles.manage` | Company Admin; no manager template edits or company-level grants |
| Admin assign/revoke property grants; issue/revoke delegation | `property.access.manage` | Company Admin in company scope; never manager-delegable |
| Restricted property invitation or grant/revoke | `property.access.delegate` | Explicit target-building authority and role/permission ceilings; manager restrictions in section 4.2 |
| Executive overview | `dashboard.executive.read` | Company/selected-building scope intersected with underlying property.read/unit.read |
| Property overview | `dashboard.property.read` | Assigned building scope intersected with record reads |
| Own profile | Authenticated self-profile operation | Cannot update roles, membership status or identity verification attributes |
| Minimal team profile projection | `company.members.read` or restricted delegation target resolver | Admin company scope; delegated resolver returns only minimum invite/grant context, no directory/global memberships |
| Audit read | `audit.read` | Explicit audience/field/property policy still pending; no grant/read merely because write audit exists |
| Provision company/first admin | Restricted provisioning operator capability | Outside customer permission catalog; never inferred from Company Admin or Manager |

The approved company-administration and delegation capabilities do not approve a complete role-default matrix. Bootstrap establishes only verified Company Admin membership and confirmed company-administration authority. Detailed operational role templates and actual staff ceilings require owner confirmation before grants/activation; local schemas, guards and synthetic permission fixtures may proceed. No grant defaults from a job title. Ordinary managers receive no delegation unless Company Admin explicitly issues it.

### 4.2 Delegation policy and grant ceilings (DL-P1-004 / 008)

An authorized Company Admin issues an effective-dated delegation record for exactly one building, with allowed role IDs and permission keys. The record is paired with `property.access.delegate`; either alone is insufficient. Ceilings never include company-wide privileges, Company Admin roles, company membership/role administration, property.access.manage, property.access.delegate or provisioning. Managers cannot issue or widen delegation, including indirectly via a role template.

For every manager invite/grant/revoke and acceptance of a manager-originated invitation, authoritative database code must apply the checks below. At acceptance, authenticate the recipient and verify recipient binding, then resolve the original inviter from trusted stored intent; checks of delegation/ceilings apply to that inviter, not to the recipient. Company-Admin-originated invitations instead recheck the inviter's current company.members.invite and applicable company.roles.manage/property.access.manage authority; they do not require manager delegation records.

1. Resolve the authenticated actor and active membership/company; validate target building belongs to that company and is active.
2. Check the actor's current `property.access.delegate` grant and active delegation record for that exact building.
3. Require a property-scoped target role allowed by the ceiling; resolve current role permissions. Every permission must be inside the explicit ceiling AND the actor's current operational permissions on that building. Reject roles containing prohibited administrative/delegation capabilities, even if submitted by ID.
4. Reject self-targeted grants/revokes, Company Admin/company-scope targets, changes to role templates, unrelated properties, delegation records and company membership status. A manager cannot reactivate a suspended member, create a company, or revoke another user's company-wide/admin authority. A permitted property grant/revoke changes only the matching allowed property-scoped grant.
5. Bind invites to the verified intended recipient. For a new recipient, secure acceptance may establish the minimal active company membership needed for that one approved property grant; it confers no company-wide role. For an existing active member, add only that grant. Suspended memberships require Company Admin review. Consume once with grant and audit atomically.
6. Recheck inviter authority, role contents and ceilings at acceptance. If delegation expired/revoked or no longer covers the request, deny activation rather than silently downgrading or accepting stale authority.
7. Lock/revalidate relevant membership/grant/delegation state in the transaction; write audit atomically. Direct database/function calls must not evade these checks. Minimize recipient lookup output and avoid disclosing whether unrelated accounts/companies exist.

Company Admins may manage company-wide membership/roles/access within their own company; sensitive-action restrictions still apply. The exact staff ceilings and operational role defaults are pending; grant creation fails closed until explicitly specified. This does not prevent local implementation/tests with synthetic explicit grants.

## 5. Proposed default module access matrix

**Legend:** `V` view, `C` create, `U` update, `A` authorize/approve, `X` export, `M` manage configuration; `—` no default access. All grants are restricted to active company membership and authorized properties. `*` indicates subject to policy and dual-control checks, not an unconditional privilege.

This cross-module matrix remains proposed for later phases and detailed defaults. It does not override the approved P1 operation guards or grant ceilings in sections 4.1–4.2. In particular, a Manager's directory, audit or edit access is not implicitly enabled by a V/C/U cell.

| Domain / action | Company Admin | Property Manager | Finance Staff | Maint. Supervisor | Worker / Vendor | Auditor |
|---|---|---|---|---|---|---|
| Company settings, users & roles | V/M | V (staff directory only) | — | — | — | V (limited) |
| Properties, blocks, floors, units | V/C/U/M | V/C/U* | V | V (service context) | Assigned unit context only | V |
| Owners/residents — basic records | V/C/U | V/C/U | V (payer only) | Limited ticket contact | Assigned contact only | V (masked) |
| CNIC / sensitive identity documents | V* | V* | V* (verification purpose) | — | — | — by default |
| Occupancies, move-in/out | V/C/U/A* | V/C/U/A* | V (billing context) | V (ticket context) | — | V |
| Leases & deposits | V/A* | V/C/U* | V (finance fields) | — | — | V (redacted if needed) |
| Recurring charge rules | V/M/A* | V / propose changes | V/C/U/A* | — | — | V |
| Bills and outstanding balances | V/X | V | V/C/U/X | — | — | V/X* |
| Payment proof / draft recording | V | V/C* | V/C/U | — | — | V |
| Verify / post collections | A* | — | A* (separation of duties) | — | — | — |
| Expenses | V/A* | V/C/A* | V/C/U/A* | V/C (maintenance related) | — | V |
| Ledger / finance statements | V/X* | Summary only | V/X, post* | — | — | V/X* |
| Maintenance tickets | V | V/C/U/A | V (cost-related only) | V/C/U/A | Assigned tasks only | V |
| Assign/reassign staff/vendors | V/A* | V/A | — | V/A | — | — |
| Maintenance closure/override | V/A* | V/A | — | V/A | Mark work done (not final approval) | V |
| Worker/vendor directory | V/M | V/M* | V (payment/vendor context) | V/C/U | Self only | V (limited) |
| WhatsApp inbox, AI escalations | V* | V/A (assigned sites) | Billing messages only* | V/A (maintenance) | Assigned messages only | — by default |
| Furnished inventory / handover | V/A | V/C/U/A* | V (charge context) | V (related tickets) | Assignment-specific | V |
| Complaints | V | V/C/U/A | — | V (linked operational issues) | Assigned task only | V (redacted) |
| Parking | V/M | V/C/U | V (charges) | — | — | V |
| Operational reports | V/X | V/X (assigned sites) | Finance reports V/X | Maintenance reports V/X | Own tasks only | V/X* |
| Audit trail | V | V (assigned sites, limited) | V (financial events) | V (ticket events) | Own events | V/X* |

**Key policy:** Company Admin's broad scope does **not** mean it may silently finalize its own restricted finance adjustments or release sensitive data. Approval thresholds, dual control, and tenant privacy safeguards still apply.

## 6. Dashboards and navigation permissions

1. **Executive Overview:** company-wide portfolio/operations/collections aggregates; actions link to permitted records. Company Super Admin by default; other roles can be granted explicitly scoped summary widgets.
2. **Property Operations:** unit counts, occupancy, move-in/out, building complaints, monthly dues summary and handovers. Property Manager by default.
3. **Finance & Collections:** invoice aging, receipt verification queue, expenses, financial reports. Finance Staff; Company Admin may view/approve as configured.
4. **Maintenance Control:** work queue, worker availability, overdue SLA, AI exceptions and human takeover. Maintenance Supervisor; Property Manager may have relevant authority.
5. **Worker Task View:** assigned work only; optional. WhatsApp is preferred for initial field workforce access.
6. **Platform Admin:** internal tenant provisioning/status, kept separate from client dashboards and credentials.

Navigation is derived from capabilities. **Never** authorize a request based only on the route name or the dashboard previously shown.

## 7. Sensitive information, privacy and documents

- **Basic resident data** (name, verified contact, unit context) and **sensitive data** (CNIC, lease documents, payment proof, financial records) require distinct permissions.
- Expose minimum worker/vendor data required for the assigned service visit. Avoid full resident rosters or financial balances.
- Attachments are deferred from P1. Later sensitive files use private storage and authenticated server delivery with fresh authorization for each download/preview/range request; no reusable bearer storage URL is exposed. A copied endpoint or guessed storage key does not bypass authorization. Prevent shared caching; bytes already delivered cannot be revoked. Categories, handling/sharing and retention remain pending.
- Mask CNIC and payment references in general lists, exports and ordinary audit screens. Full unmasking, where necessary, requires a recorded justification and permission.
- Export permissions are separate from read permissions and must apply row/column filtering, record counts and auditing.
- No direct resident/owner login is required in the baseline. Residents communicate through approved channels; requester verification and consent still apply.
- P1 profiles expose self data or the minimal authorized team projection, with database/API field protection. Delegation does not grant a global staff directory. Resident/CNIC collection is deferred to P2. Audit audience/retention and full-value sensitive access remain pending, so reads without an explicit approved audience policy deny.

## 8. Approval and separation-of-duties model

| High-impact operation | Requester / preparer | Approver / verifier | Extra rule |
|---|---|---|---|
| Payment received / proof uploaded | Cashier / authorized collector | Authorized verifier | Uploaded proof does not equal collected funds |
| Receipt posting / reversal | Finance preparer | Separate authorized reviewer where policy requires | Posted records immutable; reverse and reissue |
| Monthly bill generation | Finance staff | Finance lead / authorized admin per policy | Preview amounts; idempotent generation |
| Expense approval / payment | Property manager / finance staff | Configured approver | Threshold-based controls; create != approve |
| Deposit deduction/refund | Property manager / finance | Authorized approver | Inventory/evidence and contract review required |
| Lease or occupancy termination | Property manager | Authorized site/company approver if required | Preserve occupancy/contract history |
| Signed furnishing handover correction | Property manager | Authorized manager + relevant signatory | Create amendment, not edit signed snapshot |
| Critical maintenance reassignment | Supervisor | Supervisor/manager per SLA policy | Record reason and prior assignment |
| Agent automation spending/urgent safety actions | AI may only suggest | Human authorized role | No autonomous financial or consequential safety approval |
| Company user role changes | Authorized company admin | Additional approval for privileged grants if configured | Audit before/after, revoke tokens/access as needed |
| Restricted property invitation/access grant | Explicitly delegated manager or Company Admin | Current deterministic delegation/ceiling check at action and acceptance | No manager self-escalation, company-wide privileges, delegation widening or unrelated-property modification |

**Pending founder decisions:** Currency thresholds; whether any one-person customer office can self-approve specific low-risk operations; dispute handling; legal document signatories; platform support access policy. Until settled, use the safer approval path and do not invent threshold values.

## 9. Authentication and authorization sequence

**Neon revision:** provider choice is pending (DL-P1-020). PostgreSQL cannot trust arbitrary JWT claim/session variables. The proposed signed, DB-verified transaction context and non-owner role boundary are specified in SYSTEM_ARCHITECTURE section 4 (DL-P1-022). Resolve actor from verified external identity and current DB membership, never a client actor/company assertion. Direct SQL calls and pooled connection reuse require negative tests. No auth flow or permission defaults are implemented/approved by the provider change.

This sequence governs ordinary business access. Verified invitation acceptance is a narrow onboarding exception: the recipient may not yet have company membership. It validates authenticated verified identity, stored single-use intent and current inviter authority before atomically creating only the intended membership/grants/audit. It cannot query ordinary company records before activation. Restricted provisioning likewise uses the separate verified operator boundary, never a public membership bypass.

```mermaid
flowchart TD
    A[Request received] --> B{Valid authenticated session?}
    B -- No --> D[Reject 401]
    B -- Yes --> C{Active company membership?}
    C -- No --> E[Reject 403]
    C -- Yes --> F{Required permission granted?}
    F -- No --> E
    F -- Yes --> G{Property and record permitted?}
    G -- No --> E
    G -- Yes --> H{Workflow state and approval policy allow action?}
    H -- No --> I[Reject 409 or 422]
    H -- Yes --> J[Execute mutation and audit in one transaction]
    J --> K[Commit and return result]
```

- Obtain identity from the selected authentication provider server-side and resolve membership from trusted storage, **not** the browser's asserted role or company ID.
- Every list query requires tenant and property filters; count/KPI queries and search must use the same scopes.
- PostgreSQL Row Level Security is defense in depth. Define/test membership and property policies for direct access; privileged database credentials stay server-only and must not become a bypass for application authorization.
- For consequential multi-row mutations/state transitions, commit the authorized business change and required audit in the same database transaction; audit failure rolls back the business change.
- Non-authorization of a record must also block deep links, file downloads, exports, API actions and messaging context retrieval.
- Treat suspended membership, role changes and revoked property assignments as effective immediately for subsequent actions. Avoid long-lived permission caches.
- Persist effective-dated grant/revoke history; every consequential mutation and audit event commits atomically. Recheck inside database functions; serialize sensitive writes against revocations. No direct ordinary-role audit insert/update/delete or role/grant table mutation outside authorized paths.
- No public self-signup. Verified-recipient invitations are single-use with expiry, safe resend/replay handling and no pre-acceptance access. Login method and concrete invitation/session limits require technical selection before the corresponding Auth flow; no passwordless/password policy is invented by this document.

## 10. WhatsApp, AI and non-dashboard actors

- **Resident WhatsApp message:** identify and verify sender/unit before disclosing any private property or ticket data. The message is an *intake event*, not a logged-in admin session.
- **Technician WhatsApp acceptance:** validate signed/unguessable action token or approved secure channel mapping to a specific ticket, actor and allowed transition; never trust free-form ticket IDs alone.
- **AI agent:** not a super user. Its allowed tools should be individually enumerated (e.g. classify issue, propose ticket, check permissible worker schedule, send preapproved acknowledgement). Every action re-runs server-side deterministic checks.
- **Human takeover:** only permitted supervisor/manager; capture actor, reason, timestamp and paused/resumed state.
- **Emergency or monetary actions:** require human authorization under defined policies. No unreviewed legal/financial changes.
- **Webhooks:** verify provider signatures, reject replay/duplicates and authorize against mapped company/property context before mutating records.

## 11. Company administration and platform support

- Company Super Admin may invite users, assign company roles and property scopes, issue bounded manager delegation and revoke membership. Audit reads require the pending audience policy; write audit is mandatory. Additional review for privileged grants, final-admin recovery and operator identity remain pending rather than assumed approvals.
- Property Managers may invite/grant only under section 4.2. They cannot use company administration/provisioning endpoints or delegate their delegation authority onward.
- Company membership cannot be created or elevated using a user-selected arbitrary company ID.
- Elarion Platform Admin can provision customer tenants and inspect service/integration health. If temporary customer-support access is later approved, design a **time-bound, explicitly authorized, audited support session**; it is disabled by default.
- No cross-company reporting with resident identity or financial details. Aggregate platform telemetry should be appropriately minimized/de-identified.

## 12. Minimum implementation tests

| Test ID | Scenario | Expected result |
|---|---|---|
| AUTH-01 | Unauthenticated user opens invoice API | 401 / no data |
| AUTH-02 | Member of Company A requests Company B unit by ID | 403 or existence-hiding 404; no data |
| AUTH-03 | Manager assigned Building A opens Building B resident | Denied, including attachments and export |
| AUTH-04 | Worker calls finance report endpoint directly | Denied |
| AUTH-05 | Worker can access assigned ticket but not other workers' tickets | Allowed only for assigned ticket |
| AUTH-06 | Cashier uploads payment proof then tries to self-verify without grant | Verification denied; outstanding unchanged |
| AUTH-07 | Requester tries to approve own restricted expense | Denied when dual-control rule applies |
| AUTH-08 | Company Admin tries a different company's user role update | Denied |
| AUTH-09 | User loses property assignment then retries cached deep link | Denied on next request |
| AUTH-10 | Finance report export omits unauthorized buildings/columns | Filtered and audited |
| AUTH-11 | Guest obtains copied private document path | No unauthorized download |
| AUTH-12 | Forged WhatsApp acknowledgement or webhook replay | Rejected or idempotently ignored |
| AUTH-13 | AI attempts an unallowlisted financial action | Blocked; audited escalation |
| AUTH-14 | Auditor performs `POST` mutation | Denied |
| AUTH-15 | Dashboard KPI query uses mixed-property data | Only authorized property totals |
| AUTH-16 | Suspended company membership continues active session | New protected actions denied |
| DEL-01 | Manager without explicit delegation invites a recipient | Denied; no invitation/grant |
| DEL-02 | Manager delegated Building A invites an allowed role within current permissions/ceiling | One property-scoped grant after verified acceptance; no company role |
| DEL-03 | Manager submits Company Admin/company-scope role or provisioning call | Denied, including direct database calls |
| DEL-04 | Manager grants to self, edits a role template, delegates delegation or widens ceiling | Denied; no grant/template/delegation changes |
| DEL-05 | Manager at A changes B access or permissions outside own authority/ceiling | Denied with no unrelated changes |
| DEL-06 | Inviter loses delegation or role permissions before acceptance | Acceptance denied; no active grant |
| DEL-07 | Recipient mismatch, expired/replayed invite or suspended target membership | Denied; replay cannot create duplicates; suspended target requires admin review |
| DEL-08 | Manager uses allowed role ID whose contents were broadened beyond ceiling | Denied after resolving current permissions |
| DEL-09 | Manager revokes target's company-wide/admin or unrelated-site grant | Denied; target's other authority preserved |
| AUD-ATOMIC | Audit insertion fails during allowed grant/revoke | Whole mutation rolls back |

Implement unit tests for permission resolution, integration tests for actual database/RLS rules and end-to-end tests for role-specific screens. Include **negative tests**; successful login alone is insufficient.

## 13. Phased delivery

- **Phase 1 — Foundation:** scoped temporal roles, derived `property_access`, bounded manager delegation, verified single-use invitations, protected navigation, secure building/unit operations, RLS and atomic audit. Verify cross-company, cross-property, delegation, invitation replay and revoked-user denial before further modules.
- **Phase 2 — Residents:** sensitive PII masking, verified contacts, ownership/occupancy record restrictions, limited move-in/out approvals.
- **Phase 3 — Billing:** separate record/verify/post permissions, restricted exports, financial review state.
- **Phase 4 — Maintenance:** supervisor-worker assignment scopes, staff/vendor minimal-access work orders.
- **Phase 5 — WhatsApp AI:** webhook validation, tool allowlists, sender verification, human takeover.
- **Phase 6 — Operations:** legal documents, inventory handover approvals, parking/complaint access, finance extension controls.
- **Phase 7 — QA & Deployment:** adversarial authorization and property-boundary checks, complete audit and incident-response review.

## 14. Open decisions / founder approval required

1. Which customer roles can approve monthly charges, write-offs, refunds and high-value expenses?
2. Are finance users assigned per building or across all company properties by default?
3. Who can read unmasked CNIC, signed leases and payment proofs, and for what legitimate workflow?
4. Can Property Managers manage workers in other buildings for shared service staff?
5. Should there be a separate cashier role from accountant/finance lead at launch?
6. Who can close disputed tickets and waive resident confirmation?
7. Should external vendors use WhatsApp only, or receive a limited login?
8. What procedure authorizes temporary Elarion support access, if any?
9. Are read-only auditor accounts necessary for the first pilot?

Until decisions are made, use least privilege and require explicit approval for consequential actions. Record approved decisions in `docs/02-management/DECISION_LOG.md` and update this document before implementation.

## 15. Acceptance criteria

The first item gates design/local implementation; remaining runtime evidence gates completion of its implemented phase, not permission to begin unrelated local work:

- P1 canonical operation keys and scoped delegation rules are defined. Detailed role-default matrices, actual staff ceilings and audit audiences remain pending before those grants/reads are activated; unrelated local implementation and explicit synthetic fixtures may proceed.
- No role can perform forbidden actions by calling APIs directly.
- Company and property isolation are enforced in server handlers and tested under actual PostgreSQL RLS policies.
- Every privileged mutation has an actor, target, timestamp and audit trace.
- Worker/vendor access does not expose unassigned resident records.
- Sensitive document access and report exports follow explicit permission rules.
- Payment verification and high-impact approvals have non-self-approval policies where required.
- Architecture and database specifications are synchronized with the finalized role model.

---

**Document status:** DL-P1-004/008 founder policies and DL-P1-005/006/009/011 technical mechanisms synchronized on 2026-10-27. Cross-module/default policy remains proposed where noted. Follow AGENTS precedence and Decision Log approval evidence; no executable policy/migration or legal guidance is supplied.
