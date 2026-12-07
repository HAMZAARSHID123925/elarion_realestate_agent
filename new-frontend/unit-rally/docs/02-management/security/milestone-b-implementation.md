# Milestone B — Building services and UI integration

Status: local implementation / offline security candidate. No new founder approval.
This guide records implementation; approved SDDs retain precedence.

## Entry points and contracts

- Existing `/buildings` and dashboard remain the original isolated demo.
- `/secure/buildings?companyId=<authorized-company-uuid>` is the persistent UI.
  Both Auth and building runtime factories are deliberately inactive. Missing or
  forged selection never opens customer data or falls back to demo records.
- `/building-integration-demo` injects an explicitly labelled browser-instance
  synthetic Pakistani fixture into the same new component. It has no authentication,
  database authority, customer records, persistent storage or production fallback.
  Refresh discards all changes. Fixture validation is not production authorization.
- `src/lib/buildings/contracts.ts`: shared Zod query/command/record/page contracts.
  All four entities use UUIDs, explicit company/property scope and version evidence.
  Floor/block references are nullable only where the approved hierarchy permits it.
- `src/server/buildings/service.ts`: validates requests and scoped repository evidence.
  `BuildingRepository.list` supports kind, property, exact ID, literal search,
  active/archived/all status and page/pageSize (maximum 50, stable name/ID ordering).
  Detail is an exact-ID scoped list; unavailable records do not leak another tenant.
- Server Actions `listBuildings` / `mutateBuilding` resolve a fresh verified session
  on every call. The browser supplies selections, never trusted membership/actor data.
  Safe result codes are invalid, denied, conflict, unavailable and uncertain.
- `postgres-repository.ts` binds one verified restricted checkout to BEGIN, fixed
  search_path/timeouts, PID/xid-bound signed identity, one fixed parameterized RPC,
  validated result and COMMIT. No migration/admin URL or raw pool is accepted.
  Failed/uncertain checkouts are destroyed. No automatic transaction retries.

## Database candidate and authorization

`milestone-b-buildings-candidate.sql` is a separate, unexecuted forward security
candidate, dependent on all four Milestone A files. It does not edit/replay the
applied two foundation migrations, their journal/snapshots or Milestone A manifest.
`milestone-b-package.json` pins its exact hash and prerequisite hashes. Run
`npx tsx scripts/milestone-b-package.ts` offline to detect drift. This command has
no network, environment loading, SQL execution or activation capability.

Proposed operations, requiring separate review and execution authorization:

1. Create NOLOGIN/NOINHERIT/NOBYPASSRLS `unitrally_building_owner`, private
   `unitrally_buildings` schema and four fixed-search-path SECURITY DEFINER functions.
2. Allow that helper role SELECT on the authority tables and four hierarchy tables,
   INSERT/UPDATE on hierarchy only, INSERT-only audit access, and execution of the
   private identity verification/locking functions. Column-only SELECT on Auth
   session id/user_id/expires_at rechecks expiry using wall-clock time after waiting;
   signed envelope expiry is also checked against wall-clock time. No bearer-token
   SELECT or Auth writes. No DELETE, table ownership, Auth credential access,
   audit reading or grant/membership mutation authority.
3. Add role-specific FORCE-RLS policies for the NOLOGIN helper's narrowly listed
   operations. These are privileged trusted-helper policies; their true predicates
   are not user authorization. RPC code independently verifies identity, current
   membership, effective scoped role/permission and lifecycle. Runtime receives
   schema USAGE and EXECUTE on `list`/`mutate` only, no raw DML or private helper access.
4. Revoke temporary operator SET memberships; assert owner/search_path/role/RLS,
   private-helper execution denial and continued runtime DML denial before COMMIT.
   No login, business data, extensions, provider ACL/default changes or TEMP changes.

`allowed` intentionally handles archived building scopes for controlled restoration;
the existing active-only `unitrally_security.authorize` is unchanged. It is private
and cannot be used by runtime to manufacture a new purpose. Entry RPCs compare the
signed purpose/company and recheck locked verified identity. Capability hints expose
only applicable permission actions and never substitute for mutation checks.
Mappings follow ROLES_PERMISSIONS §4.1: property.read for hierarchy, unit.read for
units, property.create for buildings, property.update for block/floor create/edit,
explicit property.archive/restore for their lifecycle, and corresponding unit keys.
No new role defaults/ceilings are seeded or approved.

## Integrity and concurrency

Every RPC takes the same company advisory transaction lock (hash seed 72461) as
Milestone A access revocations, then locks/rechecks identity. Mutations lock the
target row and compare expectedVersion. All business writes and audit insertion
commit atomically. Initial company-level serialization trades throughput for simpler
correctness; later authority writers must use the same lock ordering. Revocation
completed before a request obtains the lock is observed on its fresh evaluation.
Future profile/company suspension and role-edit services must adopt this protocol.
Trusted manual owner SQL is outside the ordinary application threat boundary.

Existing generated normalized keys, composite foreign keys, partial unique indexes
and finite-area checks remain authoritative. No application-only uniqueness proof:
database indexes arbitrate competing active unit identifiers, including restoration.
No fake block, hard delete, implicit cascade, automatic child restoration or grant
reactivation. Active descendants block archive; restore requires active ancestors
and a free identifier. Populated-floor relocation is deliberately unsupported pending
a separate controlled relocation workflow. Unit movement stays within its building.
Optional location updates preserve unrelated address JSON keys; no new required
address fields, property-name uniqueness, timezone or unit-type/area catalog imposed.
Request lengths/page limits are technical abuse bounds, not approved business policy.

Audit records store verified profile actor, scoped entity, operation, before/after
version references and minimized version/field snapshots plus archive reason.
Location text is excluded from snapshots; a locationChanged flag records its change
without copying addresses into audit metadata. This is not full address reconstruction.
No ordinary audit browsing is introduced.
An audit insertion failure rolls back the business mutation.

## UI behavior and local verification

The shared integration workspace implements authorized property selection, entity
tabs/selectors, search, status filtering, pagination, permission hints, edit details,
parent-aware forms (including level/type/area), confirmation, pending/error/empty
states and mutation feedback. Creates retain one UUID across review/confirmation.
Version/identifier conflicts require reloading fresh evidence. An uncertain COMMIT
disables further submits until the user reloads and reconciles; it is never retried
automatically. The server and SQL recheck all capabilities regardless of UI controls.

Run `npm run dev` and open `http://127.0.0.1:3000/building-integration-demo` for
the integrated synthetic forms, or `/buildings` for the preserved original demo.
Neither requires database environment variables. The persistent route stays blocked.
Validation commands:

```powershell
npm run check
npx tsx --test --test-concurrency=1 tests/database/*.test.ts tests/database/setup-environment.test.mjs
npm run test:demo
$env:CI='1'
npm run test:e2e
npm run db:check
npx tsx scripts/milestone-b-package.ts
git diff --check
```

## Activation, recovery and remaining gates

Not authorized or live-Neon verified. First independently review this additional
helper surface, predicates, ACLs, ownership, SQL hash and actual provider baseline.
Prepare a guarded executor with exact target/operator/role/ACL checks, Milestone A
tracking/hash reconciliation, a new separate security-activation history entry,
single transaction and postconditions. This candidate is not a ready remote CLI.
Do not use Drizzle generate to duplicate Milestone A invitation interval changes:
the forward schema/snapshot baseline still needs a separately reviewed reconciliation
before further business-schema generation. No new business tables are needed here.

Require explicit package write approval, reviewed Auth/key custody and live restricted
credentials/transport, PUBLIC TEMP resolution through its separate decision (never
run Package B as part of this work), and named provisioning/role recipes. Existing
runtime validators still reject elevated users and effective PUBLIC TEMP. They have
not been relaxed. Wire runtime factories only after independent live RLS tests.

For eventual execution: failures before COMMIT roll back all package DDL/ACLs. On an
uncertain COMMIT stop, compare role/function/policy inventory and tracking hashes
read-only on an independent connection; never blindly replay or drop/reset. Because
the candidate changes no business data, rollback after a confirmed installation
means disabling application composition first, then separately reviewing removal of
its two RPC EXECUTE grants/policies and exclusively owned helper objects. Do not
drop the role while dependencies remain or revert unrelated provider defaults.

Embedded PostgreSQL tests exercise actual candidate SQL under a non-superuser
migration operator and NOLOGIN restricted runtime. They do not prove Neon TLS,
live roles/ACLs or independent multi-backend races. Native concurrent duplicate,
archive-vs-child-write and revoke-vs-write tests remain activation acceptance gates.
The original and integrated demo browser tests prove UI behavior, not authentication.
