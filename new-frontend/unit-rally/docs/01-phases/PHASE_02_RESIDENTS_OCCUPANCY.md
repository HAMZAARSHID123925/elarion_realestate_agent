# Phase 2 — Residents, Owners and Occupancy

Status: local implementation draft; not migration/security activation approval.
Founder-confirmed rule (2026-10-31 conversation): **one household per unit at a
time, multiple household members**. Other pending policies retain their status.
Phase 1 activation remains deferred. No Neon connection is needed for this work.

## Local scope and dates

People/contact records, independent recorded ownership periods, household periods
and members, move-in/out events, historical relationships and scoped metrics.
No CNIC, identity attachments, legal-title changes, rent/deposits, financial
clearance, leases or sales workflows. A name identifies each record; optional
email/phone remain unverified. Final mandatory fields need founder confirmation.

Business dates are valid ISO calendar dates with half-open periods [start, end).
End means the first day no longer occupying/recorded as owner. Adjacent household
periods are allowed; zero/reversed/overlapping periods are rejected. Multiple
members share one household. Ownership never implies residence. No restriction
on one person's relationships with several units has been invented.

## Candidate schema and backend

Separate model: src/lib/db/phase2-schema.ts. Nine tables: people,
person_properties, person_contacts, unit_ownerships, occupancies,
occupancy_members, occupancy_movements, occupancy_workspaces, occupancy_requests.
Composite FKs bind company/property/unit/person. Deferred primary-contact FK
requires membership in the same household. GiST exclusions reject household
overlap and duplicate same-person ownership intervals. Existing private btree_gist
is a dependency; it is not installed here. Ended periods and member/event history
cannot be rewritten/deleted. Relationship creation validates active hierarchy and
person roles. No shares/legal title or co-ownership totals are modeled.

`npx tsx scripts/generate-phase2-candidate.ts` generates the forward SQL, snapshot
and hash manifest under db/phase2-candidates. Original migrations, journal and
frozen packages are unchanged. Custom constraints/triggers are an explicit SQL
overlay to the Drizzle snapshot and must accompany a future reviewed migration.
The candidate enables/forces RLS, installs restrictive false policies and revokes
ordinary/PUBLIC access. It grants no permission, credential or provider privilege.
Trigger helpers are SECURITY INVOKER with fixed search paths and no PUBLIC execute.

Typed domain services share a transactional local specification repository with
the prepared SQL adapter. The adapter serializes property workspace writes,
checks revisions, stores request digests, and requires an atomic audit callback.
It creates no clients or credentials. Its injected Phase2UnitOfWork must bind
the existing signed identity and fresh approved module/property authority and
commit/rollback audit with the operation. No production provider is supplied.
The default runtime always returns unavailable; Phase 1 property/unit permissions
are not treated as resident/owner grants. Local SQL tests inject isolated fixtures,
not a production authorization provider.

## Frontend review

/residents-demo, /owners-demo and /occupancy-demo share isolated memory in the
existing shell. Includes profiles, add/edit/archive/restore, owner assignment/end,
household move-in/out, history, property filters, search/sort/pagination, scoped
counts, confirmation dialogs and loading/error/empty states. Contacts are masked
for presentation and unverified. Admin/assigned-manager/revoked fixtures are demo
controls, not approved roles or real authentication. Changes survive client-side
navigation only and reset on refresh. Phase 1 demo data is a separate fixture.
/secure/residents and /api/occupancy remain explicitly unavailable.

Start `npm run dev`; open http://127.0.0.1:3000/residents-demo. No credentials needed.

## Remaining policy and activation gates

- Founder approval of Phase 2 operation/PII audiences and scoped grants. No new
  canonical permissions or live role defaults were inserted.
- Mandatory fields, verified contacts, retention, sensitive identifiers,
  shared-person editing, move approvals/backdating and correction workflows.
  Editing shared contacts rejects actors lacking any linked-property access.
- Co-owner shares/percentages, aggregate validation and legal evidence remain
  unimplemented; owner capture is an operational demo only.
- Existing-household member changes and correction of ended periods are disabled
  pending history rules. Move-out ends the whole household and implies no deposit,
  handover, damage or financial clearance.
- Reviewed Phase 2 RLS/helpers/ownership, audit-only mutation permissions and a
  signed Phase2UnitOfWork are still required. Current deny-only SQL cannot enable
  production CRUD. Cross-module unit archive protection for active occupancy/
  ownership requires a reviewed helper before live integration.
- Native separate-backend races and live Neon/browser persistence are unverified.
  Memory concurrency tests and embedded PostgreSQL constraints are distinct evidence.
- Live use depends on separately authorized Phase 1 trusted login/identity access,
  then review/application of the Phase 2 migration and security package. Do not
  retry F2 or use owner credentials for routine business access.

## Verification commands

`npm run check`, `npm run test:db-config`, and
`npx playwright test tests/e2e/phase2.spec.ts` (desktop/mobile).
All implementation evidence here is local/offline unless explicitly stated otherwise.
