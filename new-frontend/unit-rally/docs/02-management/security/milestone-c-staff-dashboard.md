# Milestone C — Staff, scoped assignments and dashboards

Status: local implementation and offline SQL candidate, PROPOSED_NOT_APPROVED.
No founder policy approval or live database/authentication activation is recorded.

## Screens and shared shell

- `/staff-demo`: synthetic access directory, details/assigned properties, explicit
  role assignments/removal, suspend/resume/revoke, invitation authoring/resend/cancel.
- `/operations-demo`: Executive, delegated-manager and restricted-staff permission
  fixtures. Personas are synthetic explicit grants, never production role defaults.
- Both use the existing AppShell, tokens, controls and confirmation dialog. Staff
  and dashboard navigation is available in the demo shell. Fixtures reset on refresh
  or persona change, have no authentication authority, and send no email.
- `/secure/team?companyId=...` and `/secure/dashboard?companyId=...&view=...`
  remain inactive behind fresh Auth and `getStaffRuntime` interlocks. A failed live
  request cannot select a fixture. Delegated team entry additionally selects the
  exact property with `propertyId=...&delegated=true`.
- Company self-access navigation reflects explicit current permission scopes;
  following a delegated link still requires an active ceiling at the SQL boundary.
  The live shell receives controlled navigation and does not silently show demo data.
- Building/unit drill-down links pass the same selected property and kind to the
  existing Milestone B component. Total KPI links scroll to the matching authorized
  building list or unit-readable property breakdown, rather than unscoped records.

These are access-membership profiles, not a new HR employment subsystem. No phone,
CNIC, address, salary, global Auth email directory or unrelated resident records.

## Staff repository and authorization contract

`src/lib/staff/contracts.ts` defines strict Zod command/query/result schemas.
`src/server/staff` owns service validation, scoped receipt checks, fixed SQL transport
and encrypted invitation staging. Server Actions in `/secure/team/actions.ts` resolve
a fresh verified session and validate all selections. IDs canonicalize to lowercase.
Raw capability digests, actor IDs, ceilings and arbitrary permission arrays cannot be
submitted as trusted command fields. No API accepts a role name as authority.

`list` has company or property mode, property context, optional exact target,
literal display-name search and stable pagination (maximum 50 members/page). Company
mode requires company-scoped `company.members.read`; it returns minimal display name,
effective membership state/version and scoped grant history. Its property selector is
assignment context, not an implicit filter that hides other company members.

Property mode requires `property.access.delegate` plus an active matching delegation.
It never returns a directory: only the supplied exact, active, non-self membership
reference may be resolved. Output grants are restricted to that property and the
current ceiling. Foreign or ineligible references yield no target. Minimal lookup
does not disclose another company's memberships, contact records or Auth account.

Role choices come from existing non-archived catalog-valid roles. Company-wide
invitation roles require existing company invite/role-management authority. Property
assignments require company-scoped `property.access.manage`, or delegated authority
with allowed role, all target permissions inside the explicit ceiling AND the actor's
current property permissions. Delegated roles cannot contain company/admin, onward
delegation, executive, provisioning or pending audit powers. No actual default role,
ceiling or approval row is installed by this package.

Commands: assign/remove property role; company membership suspend/resume/revoke;
invite/resend/cancel. Company lifecycle commands carry no property context and require
company membership plus role-management authority. Managers cannot use those commands,
change their own property grants or touch another property/company. Resume cannot
restore revoked/expired memberships, globally suspended profiles or unverified
identities. Recovery remains the restricted Milestone A workflow.

Membership authorization_version protects concurrent changes; grants use existing
exclusion constraints and immutable effective-date history. A new interval cannot
retroactively overlap a revoked grant's historical effective interval. Company lock
ordering (seed 72461), identity locks and fresh permission evaluation match A/B.
Final-admin checks use verified identity issuer, active membership/roles and catalog
v1, with the existing proposed five-key administration recipe. Its founder approval
remains a live activation gate. Mutations and audit commit together; audit failures
roll back access changes. Audit metadata includes request/target/version references
and reasons without copying recipient emails or capability material.

Receipts bind company, request, operation and affected ID before COMMIT. Every pooled
checkout is reverified; context is transaction/PID/xid bound. No owner/migration URL,
automatic retry or privileged credential fallback. Uncertain commits stop further UI
submits and require independent reconciliation. Assignment retries are conflict-safe,
not an automatic promise of success: reload current history/version before retrying.

## Invitations and encrypted transactional staging

Existing Milestone A intent/verified-recipient consumption is reused. Resend rotates
to a fresh request/capability, preserves stored recipient/role/interval, rechecks
authority and supersedes the old invitation in one transaction. Accepted/cancelled/
superseded intents cannot be resent. Expired grant intervals require a new explicit
invitation, not a silent extension. Multi-grant legacy resends are rejected for
review rather than silently dropping grants. Cancellation preserves history.
Only company readers or the delegated actor's own property intents are listed.
Latest 50 intents are shown; full historical export is not implemented.

No expiry or grant duration is inferred from a job title. The UI requires explicit
timezone-bearing dates and explicit consent for an open-ended grant. The existing
candidate's 24-hour invitation upper bound is technical preparation; live expiry/rate
policy remains subject to activation review. Pending means an intent, not delivery
or verified recipient ownership. Acceptance still requires the existing verified
identity/single-use flow; no public or implicit signup is introduced.

Founder decision still needed before live delegation: whether a delegated grant's
end must be bounded by the delegator/delegation interval, and whether later revoking
the delegator should cascade to already accepted staff grants. Current offline
candidate keeps each explicit grant interval/history independent: revocation stops
new delegation and pending acceptance, but does not silently revoke other people's
previously accepted grants. This is documented candidate behavior, not an approval
of unlimited staff durations or a transitive-revocation policy.

The repository refuses invite/resend before acquiring a DB connection if no outbox
stager is configured. `createEncryptedInvitationOutbox({companyId,keyId,key})` takes
an injected 32-byte server key. AES-256-GCM uses a fresh 12-byte nonce, 16-byte tag,
and authenticated company/request/key-ID/domain binding. No plaintext capability or
key is passed to SQL, logs, receipts or browser state. The same transaction stages
encrypted bytes through a narrowly scoped RPC; a staging failure rolls back intent,
audit and business changes. The private FORCE-RLS outbox has no runtime table access.

No delivery consumer, SMTP/API provider or real sender is activated. A future reviewed
worker must have its own minimum privileges, decrypt with the recorded key ID/AAD,
compare capability digest to the stored intent, resolve its original recipient from
that intent, recheck expiry/revocation/supersession/current inviter authority, and
send only committed work. Retry, suppression, retention and delivery acknowledgments
need that operational package. Outbox staging is not evidence of email delivery.

Key custody is pending: provision separate per-environment keys through an approved
secret mechanism; retain old decryption keys for queued work; never reuse signing
keys as encryption keys; review rotation/re-encryption and incident revocation.
No key or credential is provisioned here. No new environment variable is read by this
milestone. Demos require none. Existing restricted Auth/runtime/context configuration
and explicit injected outbox key/provider are requirements for eventual composition;
no guessed provider/API variables have been added to `.env.example`.

## Dashboard contract

`overview({companyId,view,propertyId})` accepts executive/property views. Executive
requires company-scoped `dashboard.executive.read`; property view requires current
`dashboard.property.read` in the applicable scope. A job title never selects grants.
Restricted finance/other staff get this P1 overview only with explicit keys.

- Active buildings: distinct non-archived IDs in selected company/property scope,
  intersected with the dashboard permission AND property.read.
- Registered active units: distinct non-archived units in those buildings with
  unit.read, under active mandatory floor and optional real block ancestors.
- Per-property units are null when unreadable. Total is null when no unit-reading
  scope exists, rather than a fabricated zero. Mixed scopes count only the readable
  subset and label that scope explicitly. Duplicate applicable grants never multiply
  counts. An authorized empty selection is zero; unauthorized dashboard access denies.
- Response includes company/view/selection, as-of time, permitted property rows and
  `auditAvailable:false`. No occupancy, revenue, collection, billing, maintenance,
  block KPI or invented recent-activity events. Audit reads remain policy-blocked.

Reads use current state under one guarded transaction, with no shared protected
cache. Navigation/manual refresh obtains fresh evidence. Re-selecting a property
changes both counts and drill-down scope; record mutations do not reuse old totals.
Independent demo routes hold separate transient datasets; this is not shared storage.

## Candidate objects, approval and recovery

`milestone-c-package.json` pins C SQL plus four A files and B SQL. Run
`npx tsx scripts/milestone-c-package.ts`; it reads files/hashes only and cannot execute
SQL, load credentials, connect or activate anything. Applied foundation SQL and A/B
packages remain unchanged. C is not added to their executed batch or Drizzle journal.

Proposed SQL creates NOLOGIN/NOINHERIT/NOBYPASSRLS `unitrally_staff_owner`, private
`unitrally_staff`, seven fixed-search-path SECURITY DEFINER functions (three private;
four runtime RPCs), and one encrypted invitation_outbox table with forced RLS.
Helper-only privileges: minimal authority/hierarchy SELECT, session ID/user/expiry
and verified-user column SELECT; restricted membership/grant/invitation updates;
grant/audit INSERT; invitation REFERENCES for the outbox FK; needed private helper
EXECUTE. Runtime gets RPC EXECUTE/schema USAGE only, no raw mutation/outbox/audit
access. Role-specific true helper predicates do not constitute user authorization:
trusted function guards independently enforce it. No BYPASSRLS or FORCE RLS removal.

One BEGIN/COMMIT wraps candidate DDL/grants/default-privilege and postcondition checks.
Unexpected existing role/schema fails rather than being accepted/replaced. Private
schema preflight uses catalog metadata. Temporary SET memberships are removed;
postconditions check role restrictions, seven function owners/search paths/private
execution, PUBLIC denial, RLS and raw-runtime access. No provider role/default ACL,
extension, login, PUBLIC TEMP or customer business data changes are proposed.

Before remote execution: independent security review; exact founder write approval;
fresh target/operator/provider/default-ACL/ownership baseline; approved A/B history
and hash reconciliation; guarded C execution/tracking/postconditions; explicit key,
credential and mail-worker approval. Forward Drizzle schema/snapshot reconciliation
remains necessary before later business schema generation. Never replay the original
foundation or use generic push/reset to activate these candidates.

Precommit failures must roll back the whole candidate. On uncertain COMMIT stop and
reconcile independently read-only against hashes, role/schema/function/policy/outbox
inventory and approved security tracking; do not automatically retry or reset/drop.
After confirmed installation, first disable runtime composition if recovery is needed.
Removing C grants/functions/role or encrypted outbox rows requires a separately
reviewed dependency and queued-invitation retention plan; do not discard queued
capabilities or revert unrelated provider privileges as a shortcut.

## Local validation and remaining gates

Use `npm run dev`, then `/staff-demo` and `/operations-demo`. Run `npm run check`,
serial database/security tests, `npm run test:demo`, `CI=1 npm run test:e2e`,
`npm run db:check`, both B/C package checks and `git diff --check`.
Actual C SQL is exercised in embedded PostgreSQL 18.6 under a non-superuser operator
and restricted runtime with synthetic explicit grants/ceilings. Concurrent callers
queue on one checkout; independent PostgreSQL scheduling is not proven. Live Neon,
real Auth, email delivery, production key custody and multi-backend acceptance remain
unverified. Audit visibility, real staff defaults/ceilings/durations, final-admin
recipe, multi-company eligibility, provider/sender and operational retention choices
remain pending. No founder policy status has been changed.

Fresh resumed verification, 2026-10-29: application formatting/lint/strict types/build
PASS; serial offline database/security tests 90/90 PASS; demo tests 3/3 PASS;
desktop/mobile browser tests 26/26 PASS; Drizzle journal and A/B/C hash checks PASS.
Dashboard refresh now hides old counts while pending and clears prior property
choices on denied/failed responses. No remote checks or activation occurred during
this resumed session. See DEVELOPMENT_TRACKER.md for commands and remaining gates.
