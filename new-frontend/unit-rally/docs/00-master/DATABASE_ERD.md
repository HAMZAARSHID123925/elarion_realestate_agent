# Elarion Building Management Platform — Database ERD & Data Model

**Document ID:** EBM-ARCH-003
**Version:** 0.2 (Phase 1 synchronized logical design; SQL still requires review)
**Status:** Approved policies and accepted technical directions; pending subitems in Decision Log
**Applies to:** Occupied residential buildings / high-rises only
**Repository path:** `docs/00-master/DATABASE_ERD.md`

## 1. Purpose and boundaries

This document defines the *proposed* PostgreSQL relational data model for occupied-building operations: physical buildings and units, owners and residents, occupancy, recurring bills and collections, maintenance, staff/vendors, furnished inventory, complaints, parking, audit and WhatsApp messaging. The model is intended for a **single Next.js full-stack application** with Neon PostgreSQL, with authentication and private storage providers pending, using Codex for incremental implementation.

**Permanently excluded:** developer sales ERP, buyer leads, booking files, sale installment plans, apartment sale allocations, sales file transfers and merges. Do not add these entities, placeholders or future-phase requirements.

**Design conventions:** UUID primary keys; `company_id` on tenant-owned records; `created_at`, `updated_at`; nullable `archived_at` plus archive actor/reason on archiveable master data; amounts in `numeric(14,2)` PKR (never floating point); PostgreSQL `timestamptz` for event instants and `date` for genuine business dates. Timezone default, area units and field catalogs remain pending. Names below are logical design, not executable SQL.

## 2. Principal domain relationships

```mermaid
erDiagram
    COMPANIES ||--o{ PROPERTIES : owns
    PROPERTIES ||--o{ BLOCKS : contains
    PROPERTIES ||--o{ FLOORS : contains
    BLOCKS |o--o{ FLOORS : optionally_groups
    FLOORS ||--o{ UNITS : contains
    COMPANIES ||--o{ PEOPLE : manages
    UNITS ||--o{ UNIT_OWNERSHIPS : ownership_history
    PEOPLE ||--o{ UNIT_OWNERSHIPS : owns
    UNITS ||--o{ OCCUPANCIES : occupancy_history
    PEOPLE ||--o{ OCCUPANCY_MEMBERS : resides_in
    OCCUPANCIES ||--o{ OCCUPANCY_MEMBERS : includes
    OCCUPANCIES ||--o{ LEASES : may_have
    UNITS ||--o{ INVOICES : charged
    INVOICES ||--o{ INVOICE_LINES : contains
    PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : allocated
    INVOICES ||--o{ PAYMENT_ALLOCATIONS : receives
    UNITS ||--o{ MAINTENANCE_TICKETS : requests
    MAINTENANCE_TICKETS ||--o{ TICKET_ASSIGNMENTS : routes
    WORKERS ||--o{ TICKET_ASSIGNMENTS : receives
    OCCUPANCIES ||--o{ HANDOVERS : documents
    HANDOVERS ||--o{ HANDOVER_ITEMS : includes
    UNITS ||--o{ PARKING_ASSIGNMENTS : has
    PARKING_SLOTS ||--o{ PARKING_ASSIGNMENTS : allocated
    PEOPLE ||--o{ COMPLAINTS : submits
```

**Core rule:** `units`, `people`, `unit_ownerships`, `occupancies` and `leases` are distinct. A unit can have an owner who does not live there; an occupant can change without losing ownership history; a lease is an optional legal agreement, not the occupancy record itself.

## 3. Schema groups and initial tables

**Neon revision (DL-P1-019/022):** there is no assumed `auth.users`, Supabase JWT helper or cross-provider Auth FK. Profiles use internal UUIDs with a unique external `(issuer, subject)` mapping whose final shape awaits Auth selection. Ordinary non-owner NOBYPASSRLS connections require cryptographically verified transaction-local identity context plus current membership/scope checks as specified in SYSTEM_ARCHITECTURE section 4. FORCE RLS, composite tenant FKs and atomic audit remain mandatory. SQL verification helpers/key handling require review before P1-T03 application. No business schema is created by P1-T02.

This is a *logical inventory*, not a claim that every table must be built in Phase 1.

### 3.1 Tenant, access and identity

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `companies` | `id`, `name`, `status`, `timezone`, `created_at` | SaaS tenant boundary; `timezone` e.g. `Asia/Karachi` |
| `profiles` | `id` (application UUID), external issuer/subject mapping, `display_name`, `email`, `status` | Application identity tied to Auth provider PENDING |
| `company_memberships` | `id`, `company_id`, `user_id`, `status` | Unique active user/company membership |
| `roles` | `id`, `company_id`, `name`, `is_system`, `version` | Company-scoped reviewed role templates; reject cross-company grants; detailed defaults remain pending |
| `permissions` | `id`, `key`, `description` | Canonical actions, e.g. `billing.payment.verify` |
| `role_permissions` | `role_id`, `permission_id` | Unique role/permission pair |
| `membership_roles` | `id`, `company_id`, `membership_id`, `role_id`, `scope_type`, `property_id`, `valid_from`, `valid_to`, `revoked_at`, `granted_by` | Effective-dated role grants; company scope has no property; property scope requires same-company property; permission resolves within each grant scope |
| `property_access` (derived view) | `company_id`, `membership_id`, `property_id` | Derived from active scoped grants; no independent writable access authority; view must preserve caller RLS |
| `delegation_authorities` | `id`, `company_id`, `membership_id`, `property_id`, `valid_from`, `valid_to`, `revoked_at`, `granted_by` | Company-Admin-issued per-building delegation, paired with property.access.delegate; not manager-delegable |
| `delegation_allowed_roles` / `delegation_allowed_permissions` | `delegation_id`, `role_id` or `permission_id` | Explicit ceilings; no company-wide/admin/delegation permissions; all target permissions must also remain within delegator's current property permissions |
| `invitations` | `id`, `company_id`, `inviter_membership_id` or bootstrap operator reference, `recipient_ref`, `status`, `expires_at`, `consumed_at`, `dedupe_key` | Verified-recipient, single-use intent; no plaintext credentials/tokens; external Auth delivery state separate from membership activation |
| `invitation_grants` | `invitation_id`, `role_id`, `scope_type`, `property_id` | Intended grants reauthorized at acceptance against current role contents, inviter scope and ceiling; no automatic access while pending |
| `provisioning_requests` | `id`, `operator_ref`, `company_id`, `recipient_ref`, `status`, `dedupe_key` | Restricted verified/idempotent bootstrap; external Auth side effects retried safely; no public provisioning or routine support grants |

**Authorization:** Every server operation resolves authenticated membership, role permissions and property scope; RLS applies defense-in-depth. Platform operators do not receive default unrestricted access to resident/CNIC/financial records.

P1 access invariants: Company Admins manage company-wide memberships, roles and grants. Managers may invite/grant only on explicitly delegated properties; never grant company scope, Company Admin, delegation authority or rights outside their own scope/ceiling. Managers cannot modify their own grants, company membership status or unrelated property grants. A pending invite cannot reactivate a suspended member. Role-template changes that would broaden delegated grants require Company Admin authority and full revalidation; system roles are not editable by managers. Actual role defaults/ceilings and eligibility for multi-company staff remain pending; absent grants deny.

RLS and transactional functions enforce these rules against direct calls. Minimal profile disclosure uses restricted projections/column privileges plus tenant membership checks; a global profile is not an open company directory. Sensitive resident data is deferred to P2, attachments to their later module.

### 3.2 Buildings, people and occupancy

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `properties` | `id`, `company_id`, `name`, `address`, `status` | One property/building site |
| `blocks` | `id`, `company_id`, `property_id`, `name`, `name_key`, `archived_at` | Optional real tower/block; never artificial/default blocks |
| `floors` | `id`, `company_id`, `property_id`, nullable `block_id`, `label`, `label_key`, `level_number`, `archived_at` | Building is mandatory; optional block must belong to same company/building; active labels unique within block or within the building's no-block floor group |
| `units` | `id`, `company_id`, `property_id`, `floor_id`, `unit_number`, `unit_number_key`, `unit_type`, `area`, `area_unit`, `status`, `archived_at`, `version` | Mandatory same-building floor; derive block from floor; active unit_number_key unique across building, regardless of floor/block; occupancy derived later |
| `people` | `id`, `company_id`, `full_name`, `phone`, `email`, `cnic_encrypted_ref` | Owners, tenants, residents; sensitive IDs access-restricted |
| `unit_ownerships` | `id`, `company_id`, `unit_id`, `person_id`, `start_date`, `end_date`, `share_pct` | Historical ownership links; overlapping shares validated by business policy |
| `occupancies` | `id`, `company_id`, `unit_id`, `start_date`, `end_date`, `status`, `primary_contact_person_id` | Dated household / physical occupancy; no overlapping active exclusive occupancy |
| `occupancy_members` | `id`, `company_id`, `occupancy_id`, `person_id`, `relationship`, `is_primary` | Multiple members can reside in unit |
| `leases` | `id`, `company_id`, `unit_id`, `occupancy_id`, `landlord_person_id`, `start_date`, `end_date`, `monthly_rent`, `deposit_amount`, `status`, `document_id` | Separate legal/rental contract; prevent conflicting active exclusive leases where applicable |
| `contact_channels` | `id`, `company_id`, `person_id`, `channel`, `address`, `verified_at`, `opt_in_status` | WhatsApp consent and sender verification |

**Important:** No single mutable `owner_id` or `tenant_id` field should overwrite relationship history. A cached current owner view is possible, but the source of truth is dated relationship rows.

Phase 1 hierarchy constraints: floors reference `(company_id, property_id)` and, when block_id is non-null, `(company_id, property_id, block_id)`. Units reference `(company_id, property_id, floor_id)`. Use matching parent unique keys and composite FKs; nullable block absence must not weaken the mandatory building FK. Reject writes under archived ancestors, including updates/reparenting. Changes to a populated floor's building are rejected; any later relocation workflow needs explicit review. Unit numbering scope remains the building even if floors/blocks differ.

### 3.3 Billing, receipts and collections

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `charge_rules` | `id`, `company_id`, `property_id`, `name`, `charge_type`, `frequency`, `rate_model`, `amount`, `effective_from`, `effective_to` | Maintenance, generator, lift, parking, rent where operator collects it |
| `charge_applicability` | `id`, `company_id`, `charge_rule_id`, `unit_id` or `unit_type` | Eligibility, exclusions, exemptions; explicit selection model |
| `invoices` | `id`, `company_id`, `property_id`, `unit_id`, `billing_period`, `due_date`, `payer_person_id`, `status`, `total_amount` | Unique natural invoice key under defined billing cycle policy |
| `invoice_lines` | `id`, `company_id`, `invoice_id`, `charge_rule_id`, `description`, `quantity`, `unit_rate`, `amount` | Frozen snapshots of billed rates |
| `payments` | `id`, `company_id`, `payer_person_id`, `method`, `amount`, `reference`, `proof_document_id`, `status`, `verified_by`, `verified_at` | Draft → pending → verified / rejected / voided; proof alone is not collection |
| `payment_allocations` | `id`, `company_id`, `payment_id`, `invoice_id`, `amount` | Supports part payments and one payment across bills |
| `billing_adjustments` | `id`, `company_id`, `invoice_id`, `type`, `amount`, `reason`, `approved_by` | Credits, reversals and corrections with evidence |

**Rules:** Verified payments only count toward collected totals. Sum of allocations cannot exceed verified, unrefunded payment amount. Invoice outstanding = issued charges + approved adjustments − valid allocations; never store an independently edited outstanding balance. Bill issuance and payment verification are transaction-safe and idempotent. Retain receipt numbering and receipt PDF document links where applicable.

### 3.4 Maintenance, staff and vendors

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `workers` | `id`, `company_id`, `person_id`, `worker_type`, `status`, `contact_channel_id` | Employee/vendor technician directory |
| `vendors` | `id`, `company_id`, `name`, `contact_person_id`, `status` | Company-level vendor records |
| `worker_skills` | `worker_id`, `skill_code` | Skill-to-worker many-to-many |
| `worker_property_assignments` | `id`, `company_id`, `worker_id`, `property_id`, `valid_from`, `valid_to` | Site eligibility |
| `worker_shifts` | `id`, `company_id`, `worker_id`, `starts_at`, `ends_at`, `availability_status` | On-duty/absence checks |
| `maintenance_tickets` | `id`, `company_id`, `property_id`, `unit_id`, `requester_person_id`, `category`, `priority`, `description`, `status`, `received_at`, `due_at`, `closed_at` | Ticket state machine + resident verification |
| `ticket_assignments` | `id`, `company_id`, `ticket_id`, `worker_id`, `assigned_at`, `acknowledged_at`, `ended_at`, `status` | Full assignment/reassignment history |
| `ticket_events` | `id`, `company_id`, `ticket_id`, `event_type`, `actor_type`, `actor_id`, `payload`, `created_at` | Append-only ticket history |
| `maintenance_incidents` | `id`, `company_id`, `property_id`, `category`, `status` | Optional grouping of common outages |
| `incident_tickets` | `incident_id`, `ticket_id` | Join table for correlated building incidents |

**Rules:** Assignments require skill/site/shift eligibility. Worker acknowledgement belongs to one ticket. SLA timers require policy version. Emergency language triggers human escalation instead of autonomous safety decisions. Completed != automatically closed if confirmation policy requires resident response or manager review.

### 3.5 Inventory, operations and finance extensions

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `inventory_catalog` | `id`, `company_id`, `name`, `category`, `default_unit` | Bed/sofa/AC/etc. reusable items |
| `inventory_assets` | `id`, `company_id`, `unit_id`, `catalog_item_id`, `asset_code`, `status` | Individual tracked assets when required |
| `handovers` | `id`, `company_id`, `unit_id`, `occupancy_id`, `handover_type`, `occurred_at`, `status`, `signed_document_id` | Signed move-in/move-out evidence snapshot |
| `handover_items` | `id`, `company_id`, `handover_id`, `catalog_item_id`, `asset_id`, `quantity`, `condition`, `description` | Immutable signed snapshot detail |
| `inspections` | `id`, `company_id`, `unit_id`, `occupancy_id`, `inspected_at`, `status`, `report_document_id` | Checkout comparisons and reviews |
| `complaints` | `id`, `company_id`, `property_id`, `unit_id`, `complainant_person_id`, `category`, `description`, `status`, `assigned_membership_id` | Non-maintenance disputes |
| `parking_slots` | `id`, `company_id`, `property_id`, `slot_number`, `status` | Unique active slot within property |
| `parking_assignments` | `id`, `company_id`, `slot_id`, `unit_id`, `person_id`, `vehicle_registration`, `start_date`, `end_date` | Prevent simultaneous restricted-slot assignment |
| `expenses` | `id`, `company_id`, `property_id`, `vendor_id`, `category`, `amount`, `date`, `status`, `payment_ref` | Draft, approved, paid and posted are separate concepts |
| `ledger_accounts` | `id`, `company_id`, `code`, `name`, `type` | Phase 6 finance extension |
| `journal_entries` | `id`, `company_id`, `source_type`, `source_id`, `status`, `posted_at` | Append-only posted accounting record |
| `journal_lines` | `id`, `company_id`, `entry_id`, `account_id`, `debit`, `credit` | Debits = credits enforced before posting |

Signed handovers are immutable; amendments create new versioned records. Damage charges require documented review and authorization, never automated deduction from image classification.

### 3.6 Communications, documents and audit

| Table | Primary fields | Key constraints / purpose |
|---|---|---|
| `conversations` | `id`, `company_id`, `channel`, `property_id`, `person_id`, `status` | Verified chat context and handoff |
| `messages` | `id`, `company_id`, `conversation_id`, `provider_message_id`, `direction`, `body_ref`, `delivery_status`, `received_at` | Provider message ID unique for idempotency |
| `agent_runs` | `id`, `company_id`, `conversation_id`, `intent`, `confidence`, `decision`, `status`, `policy_version` | Model output and rule-engine decisions traceable |
| `automation_jobs` | `id`, `company_id`, `job_type`, `dedupe_key`, `status`, `attempts`, `scheduled_at` | Durable retries and deduplication; actual worker mechanism TBD |
| `documents` (later) | `id`, `company_id`, `property_id` or constrained entity link, `category`, `storage_path`, `mime_type`, `checksum`, `uploaded_by`, `created_at` | Deferred from P1; private metadata linked to authorized entity; sensitive delivery freshly authorizes each download/preview/range request |
| `audit_events` | `id`, `company_id` or explicit provisioning context, nullable `property_id`, `actor_type`, `actor_id`, `action`, `entity_type`, `entity_id`, `before_ref`, `after_ref`, minimized `metadata`, `occurred_at` | Append-only record written atomically with consequential mutation; no raw credentials/CNIC; visibility and retention remain pending |

A single business event must not produce duplicate tickets, invoices, payment postings or assignments when webhook delivery is retried.

## 4. Integrity and security invariants

1. **Tenant boundary:** No cross-company foreign key mismatch. Where needed, use composite foreign keys `(company_id, id)` and enforce tenant-scoped references in database functions and policies.
2. **Property scope:** Staff only access assigned sites and approved cross-property functions; enforce server-side and via RLS where feasible.
3. **Unique active units:** `units` unique by company + building + normalized unit number among non-archived records, including concurrent creation/restore and different blocks/floors.
4. **Occupancy:** Prevent conflicting active exclusive occupancy periods for the same unit; clarify shared occupancy policy before implementing exclusion constraints.
5. **No destructive history:** Ownership, occupancy, assignments, verified payments, posted journals and signed handovers are historical records.
6. **Financial exactness:** Use `numeric`, transaction locks, unique dedupe keys, no in-place edits to posted records.
7. **PII minimization:** CNIC optional and protected, avoid raw ID values in logs, exports and URLs.
8. **Webhook safety:** Verify provider signatures, ensure message deduplication, process external events asynchronously where appropriate.
9. **Document access (later):** Private buckets and freshly authenticated/authorized sensitive delivery; reusable bearer links are not a substitute for current authorization. No P1 attachments.
10. **Consistent statuses:** State transitions validated in server/database; never trust status supplied by client without checking transition permissions.

## 5. Recommended indexes and constraints

- `units`: partial unique `(company_id, property_id, unit_number_key)` WHERE archived_at IS NULL; index `(company_id, property_id, floor_id)`.
- Identifier normalization v1: trim outer whitespace, apply Unicode NFC and one deterministic case-insensitive canonicalization consistently in database constraints/functions and shared validation. Preserve display value, punctuation and leading zeros. The exact database-supported Unicode/case algorithm is a technical migration-review gate; test its parity rather than assuming application and database lowercasing agree.
- `floors`: partial unique `(company_id, block_id, label_key)` for active rows with block_id IS NOT NULL; separate partial unique `(company_id, property_id, label_key)` for active rows with block_id IS NULL. Do not rely on ordinary nullable-key uniqueness to enforce the no-block group.
- `blocks`: active normalized name unique per building. Property-name uniqueness/required address/type/area catalogs remain pending; immutable UUIDs are authoritative building identity.
- `company_memberships`: unique `(company_id, user_id)` if only one membership row per user/company.
- `membership_roles`: prevent duplicate/overlapping equivalent active grants in the same scope; validate scope shape and company-consistent membership/role/property references. `property_access` derives distinct authorized properties; it is not a grant table.
- Delegation ceiling joins require unique grant pairs and consistent company/role references. Invitation dedupe and consumed state prevent duplicate acceptance; provisioning dedupe prevents duplicate bootstrap.
- `invoices`: unique *issuance idempotency key* derived from company/unit/period/bill-type; specific unique constraint depends on invoice grouping policy.
- `messages`: unique `(company_id, channel, provider_message_id)` when provider ID present.
- `automation_jobs`: unique `(company_id, dedupe_key)` for non-null dedupe keys.
- `payment_allocations`: index `(company_id, invoice_id)` and `(company_id, payment_id)`.
- `maintenance_tickets`: indexes `(company_id, property_id, status, received_at)` and `(company_id, unit_id)`.
- `audit_events`: index `(company_id, entity_type, entity_id, occurred_at)` and scoped property/time queries; retention/access policy remains pending, with no deletion/purge job until approved.
- `unit_ownerships`, `occupancies`, `leases`, `parking_assignments`: index by unit/slot and effective date range.

**Implementation note:** PostgreSQL partial indexes, exclusion constraints, and transaction isolation choices need detailed SQL tests before approval. Not every logical rule can be enforced by a simple index.

### 5.1 Archive, restore, transactions and concurrency (Phase 1)

Use soft archive only for operational master data, preserving UUID/references and audit. Allow archived identifier reuse. Reject parent archive while active children/descendants exist; archive bottom-up without implicit cascades. Restore top-down under active ancestors, rechecking normalized unique keys; a collision returns a safe conflict and preserves both histories. Concurrency locks must prevent an active child being created while its parent archives. Archiving a property does not silently delete or reactivate access grants; inactive ancestors block operational access, and authorization/grant validity is rechecked on restore. Revoked/expired grants remain revoked/expired. Module-specific operational-reference restrictions are a gate before later modules, not invented financial policy.

Use narrowly bounded transaction functions for mutation + audit, expected-version edit checks and retries. Recheck current authorization inside transactions. Serialize grant/revocation and related writes; denied attempts cannot partially create records/grants. External Auth invitation delivery is not atomic with PostgreSQL; preserve durable intent and safe retry state.

## 6. Example data lifecycle

### 6.1 Resident move-in

1. Admin identifies existing unit and creates/finds `people` records.
2. Validates occupancy availability and registers `occupancies` + `occupancy_members` in a transaction.
3. Records verified/consented `contact_channels`.
4. If furnished: captures `handovers` + `handover_items`, attaches photos and signed agreement.
5. Refreshes property occupancy counts; audit event recorded.

### 6.2 Monthly billing

1. Admin configures `charge_rules` and applicability.
2. Server previews a specific period's invoices and payer responsibility.
3. Authorized user confirms generation; system transactionally creates `invoices`/`invoice_lines` with stable dedupe keys.
4. Residents/owners receive approved invoice communication (subject to opt-in and WhatsApp policies).
5. Verified `payments` link via `payment_allocations`; aging reports derive from source records.

### 6.3 WhatsApp maintenance ticket

1. Verified inbound `messages` event received; duplicate provider delivery is ignored.
2. Map sender to `contact_channels` and relevant unit; request verification if ambiguous.
3. AI classification is captured in `agent_runs`; deterministic rules decide whether ticket creation is authorized.
4. Create `maintenance_tickets` and eligible `ticket_assignments`, record `ticket_events`.
5. Queue notification; worker acknowledgement updates assignment; overdue triggers escalation.
6. Resolution evidence and closure approval preserved in ticket history.

## 7. Phase-by-phase table delivery

| Phase | Minimum database scope |
|---|---|
| 1 — Foundation | companies, profiles, memberships, scoped temporal roles/permissions, derived property access, delegation ceilings, provisioning/invitation intents, properties, optional real blocks, mandatory floors, units, audit_events |
| 2 — Residents | people, ownerships, occupancies, occupancy_members, contact_channels; leases remain P6 unless separately approved |
| 3 — Billing | charge_rules, applicability, invoices, invoice_lines, payments, payment_allocations, adjustments, documents |
| 4 — Maintenance | workers, vendors, skills, site/shift assignments, tickets, assignments, ticket events |
| 5 — WhatsApp AI | conversations, messages, agent_runs, automation_jobs, contact verification enhancements |
| 6 — Operations | inventory, handovers, inspections, complaints, parking, expenses, accounting extensions |
| 7 — QA & Deployment | indexes/policies tuned based on tests, migrations verified, retention & backup/recovery validated |

Do **not** create all tables in Phase 1. Implement in migration batches with tests as each phase begins.

## 8. Decisions pending founder confirmation

| Decision | Why it matters |
|---|---|
| Can a unit have multiple simultaneous legal owners and their shares? | `unit_ownerships` constraints and forms |
| Confirmed DL-P1-003: blocks optional; floors mandatory; no default blocks | Floor directly references building; optional real block |
| Can a unit have roommates/shared occupancy and multiple rent payers? | Occupancy/lease cardinality |
| Who pays each type of charge: owner, tenant or management? | Payer selection and invoice generation |
| Can one receipt cover multiple unit invoices and one person manage several units? | Allocation logic |
| Are monthly bills maintenance-only initially, or rent too? | Billing scope and revenue model |
| What is the move-out inventory damage approval policy? | Adjustments and inspections |
| Detailed role defaults and delegation ceilings for actual staff remain pending | No implicit grants; approved scoped delegation mechanism applies |
| What are WhatsApp opt-in, identity verification and escalation policies? | Messaging/agent controls |
| Is full double-entry finance needed in the first pilot? | Phase 6 finance scope |

Open questions are **not** permission for Codex to invent business policies. Track resolution in `docs/02-management/DECISION_LOG.md`.

## 9. Acceptance checklist before implementation

- [ ] Every proposed table has a clear company tenant boundary, owner and purpose.
- [ ] Core entity separation (unit/person/ownership/occupancy/lease) is understood.
- [ ] No sales/developer workflow table exists.
- [ ] Property access policies are documented and tested with two separate companies.
- [ ] P1: concurrent normalized building-wide unit creation/reuse/restore and parent lifecycle tests pass; later billing retries are gated by P3 acceptance.
- [ ] Booking/sale-related names are absent from scope.
- [ ] Critical indexes and transaction tests are included in Phase SDDs.
- [ ] P1 minimal profiles and audit write integrity are defined; audit read/retention policy is gated before use, CNIC and document policy before later collection. Pending live-data policy does not block unrelated local synthetic-data development.
- [ ] Phase 1 schema has written approval before first migration.

## 10. Engineering handoff

This ERD is a synchronized logical baseline, **not an executable migration**. DL-P1-001/003/004/007/008/013/016 are founder-approved; accepted technical directions and pending business subitems are traced in `docs/02-management/DECISION_LOG.md`. Follow AGENTS precedence. Implement only P1 tables through reviewed SQL and synthetic fixtures; no migrations were created or executed by this update. SQL policy, transaction and Unicode-normalization details still require implementation review/tests.
