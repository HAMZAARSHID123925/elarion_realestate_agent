# P1-T03F — ownership-aware deny-only migration package

**Status: PROPOSED — NOT APPROVED FOR EXECUTION (2026-10-28).** No Neon connection
or write occurred in this task. Package A is already applied; Package B is excluded.
This package retains the P1-T03D corrections and resolves the P1-T03E trusted-extension
ownership blocker. It does not approve execution or activation policy.

## Package scope and hashes

Target: damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb. Direct migration
operator: neondb_owner, never unitrally_runtime. Runtime stays NOLOGIN/NOBYPASSRLS.

Exact SQL hashes/original journal timestamps: db/migrations/phase1-package.json.
P1-T03F hashes (SHA-256):

- 0000: `c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e` (unchanged).
- 0001: `3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb`.
- Batch: `ad6b8939c54faed4ddd99de4214bb0216174a26e0e1a55a121d902efa71ad923`.

The batch hash binds both SQL hashes, timestamps, tags and exact target/operator.
.gitattributes pins candidate SQL to LF so Windows/Unix checkouts preserve hashes.
Print the proposed package offline, without loading credentials:

```powershell
npx --no-install tsx scripts/phase1-migrations.ts --plan
```

0000 is regenerated from Drizzle: the same 22 application/Auth tables, 42 foreign
keys, 12 explicit indexes, inline checks/unique keys and ENABLE RLS. No data.
0001 adds private unitrally_extensions schema, pinned btree_gist 1.8, two native exclusion
constraints and private extension-schema denial. Extension-managed function ACLs
remain untouched; their ownership, membership and effective-access boundaries are
verified separately as described below. It retains all 22-table
ENABLE/FORCE RLS, table/schema revocations and immutable audit function/two triggers.
There are NO permissive policies, application grants, login/credential changes,
Auth activation, signing keys, provider-default or PUBLIC TEMP changes.

The runner also creates private drizzle schema, standard __drizzle_migrations
table and SERIAL sequence; denies PUBLIC/runtime access and enables/forces RLS on
tracking. Extension installation AND this tracking DDL need explicit approval.
The second migration's custom exclusion/extension/trigger/security operations are
not represented by Drizzle snapshots: review that SQL independently on regeneration.
Candidate files remain unapplied, not repeatable CREATE IF NOT EXISTS migrations.

## Identifier normalization v1

src/lib/validation/identifiers.ts provides constants to application validation,
Drizzle generated keys/CHECKs and demo block/floor/unit forms. Free-text building
names, addresses and unrelated content remain unrestricted by this identifier rule.

1. Trim exactly U+0009–000D, 0020, 00A0, 1680, 2000–200A, 2028, 2029, 202F,
   205F, 3000 and FEFF at the edges. Ordinary interior ASCII spaces are preserved;
   interior tabs/NBSP/control characters reject. U+0085/U+180E are not edge trim.
2. Apply NFC, never NFKC. Preserve punctuation, leading zeros and display spelling.
3. Accept printable ASCII and the explicit Arabic/Urdu letter/digit whitelist in
   identifierAlphabet. Preserve existing accented Latin behavior with explicit
   case pairs: ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞŸ map to
   àáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ, plus ASCII A–Z to a–z.
   No locale-sensitive lower() or unrestricted Unicode case folding is used.
4. Unsupported scripts/letters, Turkish dotted/dotless I, sharp S, Greek, emoji,
   fullwidth forms, zero-width controls and unsupported marks reject explicitly.
   A decomposed sequence is accepted if NFC produces an allowed character, including
   e + acute and supported Arabic compositions. This is a bounded technical contract,
   not an invented founder language-policy approval; expansion needs parity review.
5. PostgreSQL uses identical constants encoded as U& SQL literals to avoid raw
   control characters/quote serialization issues. The runner requires reviewed
   C.UTF-8/builtin locale and standard_conforming_strings=on.

tests/database/identifier-vectors.ts feeds identical JS/PostgreSQL cases, every trim
character, supported NFC/case pairs and unsupported cases. The building-wide partial
UNIQUE(company_id,property_id,unit_number_key) WHERE archived_at IS NULL remains the
concurrent duplicate/restore arbiter; application checks never replace that index.

## Tenant-safe provisioning audit

provisioning_requests has UNIQUE(company_id,id). audit_events has composite
FOREIGN KEY(company_id,provisioning_request_id) in addition to the independent
request-ID FK. Company A cannot cite Company B's request or an unassigned request.
A NULL-company/property operator event must reference an existing request; its
historical context stays NULL when the request later receives a company. Tenant
reads must not infer visibility of that operator event from later request ownership.
Once company-scoped audit references exist, company reassignment is FK-restricted.
The constraints do not authenticate actors or replace the pending trusted audit writer.

## Grant intervals, concurrency and retries

Equivalent = same company, membership, role and exact scope/property. Company and
property scopes remain distinct. valid_from is finite/non-null; valid_to is NULL
(unbounded) or finite and later. revoked_at, if supplied, must be finite.

Effective interval is [valid_from,min(valid_to,revoked_at)); NULL ends are unbounded.
Revocation at/before start makes an empty interval, allowing scheduled cancellation.
Adjacent histories coexist; overlapping equivalent nonempty histories reject with
23P01. Revoked rows retain history; no deletion or silent grant merging occurs.
Two partial GiST EXCLUDE constraints handle company and property scopes, using
private btree_gist UUID operator classes and native tstzrange overlap. This avoids
trigger check-then-insert races. No new operational role grants are introduced.

The stable grant UUID is the retry identity: future callers reuse it, compare the
complete stored intent and return an idempotent receipt. Different intent at the
same UUID conflicts; no ON CONFLICT UPDATE escalation. Fresh UUIDs cannot bypass
the overlap exclusion. No grant service/API is enabled by this task.

Embedded tests cover actual exclusion/index behavior, adjacent/open-ended/revoked/
cancelled intervals, invalid dates and competing queued submissions. PGlite has a
single backend: Promise submissions are NOT independent concurrent transactions.
Native constraints supply cross-session arbitration; genuine multi-session rehearsal
remains a separate evidence gate. No postgres/initdb/pg_ctl executable was on PATH.

## Finite positive area

Both area/area_unit may be NULL. Otherwise require both, with 0 < area < numeric
'Infinity'. NaN sorts above Infinity and fails the upper bound. Zero, negatives and
negative infinity fail. Shared TypeScript unitArea uses finite positive numbers
and the same nullable-pair rule. Catalogs, maximum business size and mandatory area
are not invented. JS and PostgreSQL regression tests cover these cases.

## Prepared execution runner — not executed

scripts/phase1-migrations.ts defaults to offline --plan. No application route or
automatic package script invokes it. No connection is created by plan/library import.
Future --execute requires --approval <local-json> with confirmation exactly
EXECUTE DENY-ONLY P1 SCHEMA, the printed batchHash, exact printed target object,
nonempty approvedBy and valid approvedAt. No approval record is created here.
A flag/file is an operator interlock, not evidence replacing founder authorization.
Keep records under ignored .unitrally/; no credentials belong in approval records.

1. Verify project/branch in trusted Neon console, reserve a sole-operator window,
   review SQL/runner/hashes and obtain exact execution approval. Custom GUCs alone
   do not protect against a malicious administrator. Never substitute stock Drizzle
   migrate/push or automatic Auth migrations for this package.
2. --preflight uses only DATABASE_URL_DIRECT with strict hostname/certificate TLS
   and required channel binding. Connection defaults READ ONLY. Check exact target,
   current+session migration owner, PG18/locale, runtime flags/member/no ownership,
   exact Package A schema/database/default ACL baseline, empty public objects,
   absent Auth/extensions/tracking schemas and available uninstalled btree_gist.
   Missing/ambiguous evidence, existing objects or ANY drift stops before DDL.
3. Future approved execution repeats read-only preflight and saves non-secret
   baseline under .unitrally/. BEGIN READ WRITE, bounded timeouts, transaction advisory
   lock, fixed pg_catalog,pg_temp search path, repeat preflight and compare baseline
   BEFORE FIRST DDL. Advisory locking coordinates this runner, not arbitrary writers.
4. After public is proven empty with owner-only CREATE ACL, use fixed
   public,pg_catalog,pg_temp for Drizzle's unqualified public CREATE TABLE statements.
   Initialize/secure tracking INSIDE this same transaction. Run 0000 then 0001;
   record exactly two Drizzle-compatible hash/timestamp entries.
5. Before COMMIT assert exact tables/owner/ENABLE+FORCE RLS, zero policies,
   PUBLIC/runtime table/sequence denial, private schemas, exclusions/audit FK,
   audit triggers, application-function privilege/definer denial, ownership-aware
   extension checks and exact tracking state.
   Provider roles/memberships/defaults, database ACL/TEMP and public ACL stay unchanged.
6. COMMIT once; independently reconnect TLS READ ONLY, reverify target, postconditions
   and saved baseline. Runtime/Auth remain disabled. No automatic retry.

## Failure/reconciliation and approval checklist

- Pre-DDL mismatch: stop/close, no repair SQL. SQL or postcondition error before
  COMMIT: ROLLBACK all tracking/extension/table DDL; do not automatically retry.
- COMMIT response or ROLLBACK uncertain: close, preserve evidence, reconcile READ
  ONLY. Never claim rollback or reapply without resolving the outcome.
- Confirmed commit with failed independent verification: report committed/unverified,
  never rerun the batch. --reconcile --baseline <saved-json> checks target/batch,
  complete object/history state and unchanged baseline. Clean absence requires
  full empty-state preflight. Partial/mismatched state or missing evidence stops.
- No DROP/reset/reverse-cleanup/journal-repair code exists. After commit, any
  correction needs a separately approved forward migration.

## P1-T03F — trusted extension ownership and effective access

P1-T03E reproduced a defect hidden by a SUPERUSER fixture: trusted btree_gist
installation gives the extension to its installer but its 212 C functions to the
bootstrap superuser. The actual Neon operator neondb_owner is NOSUPERUSER. Its
REVOKE ALL ON ALL FUNCTIONS did not remove PUBLIC EXECUTE; the old postcondition
therefore could not pass. No such write was attempted on Neon.

Removed ONLY the extension-function REVOKE. No ALTER OWNER, provider-role change,
provider default change, function GRANT or superuser fallback was added. The schema
REVOKE remains, as do ALL application table/RLS/audit privileges and protections.
0000/Drizzle schema/snapshots are unchanged. The revised 0001 hash and current batch
are in phase1-package.json; earlier candidate/batch approvals cannot carry forward.

scripts/lib/function-security.ts verifies actual catalog evidence:

- Exactly btree_gist 1.8, extension schema unitrally_extensions, extension owner
  neondb_owner, relocatable, with exactly 212 function members for this pinned build.
- The schema must belong to the migration owner and have no ACL grantee other than
  its owner. Effective runtime USAGE and CREATE must both be false. This includes
  PUBLIC and inherited privileges; ANY outgoing runtime role membership also rejects
  to prevent SET ROLE paths even with NOINHERIT. Existing runtime role flags and
  preflight ownership/membership restrictions remain in force.
- Every exempt function must have pg_depend deptype=e membership in that exact
  extension, live in that private schema, use language C, be SECURITY INVOKER and
  belong to PostgreSQL's bootstrap superuser (OID 10 AND rolsuper, not a trusted name).
  Its function ACL may contain only owner/PUBLIC EXECUTE without grant option. Extra
  grantees, wrong versions/owners, moved members or definer functions fail closed.
- Every non-extension function across public, unitrally_auth and drizzle must belong
  to neondb_owner, be invoker-only, have no non-owner ACL and no effective runtime
  EXECUTE. The required audit trigger function must exist with its fixed search_path.
- An unrelated function in unitrally_extensions is NEVER exempt, even if private,
  bootstrap-owned or named like an extension function. Unknown extension membership
  in application namespaces rejects. Null/missing membership does not pass SQL's
  three-valued logic: the exception predicate uses COALESCE(...,false).

PUBLIC EXECUTE on native extension functions is retained as provider-managed object
state. has_function_privilege(runtime,fn,'EXECUTE') therefore reports true; it is
NOT a complete callability test. Fresh qualified function/type lookup also needs
schema USAGE, which runtime lacks. Tests prove qualified function calls, type
casts and object creation deny. Native GiST support operations may be invoked by
PostgreSQL's index machinery when a separately authorized query needs them; these
vetted invoker C routines do not supply application-table permissions or RLS bypass.
Catalog signatures may remain visible; metadata is not application data access.

Schema isolation is not represented as a sandbox against a compromised bootstrap
superuser, native extension implementation, or privileged cached-plan handoff.
Do not share owner-created sessions/prepared statements with runtime; ordinary
runtime connections cannot assume the owner. Application security functions retain
their independent EXECUTE denial, so they do not rely on name-lookup denial alone.
No runtime login or business access is enabled by this boundary.

Tests use PostgreSQL 18.6 / btree_gist 1.8 with current migration role NOSUPERUSER,
BYPASSRLS (matching Neon's migration-owner attribute), database CREATE and public
schema CREATE granted only within the disposable embedded fixture. Session bootstrap
is fixture setup; actual candidate SQL runs after SET ROLE to the non-superuser.
The full candidate plus catalog postconditions pass without touching bootstrap
function ACLs. Negative tests cover new public functions, PUBLIC/runtime EXECUTE,
SECURITY DEFINER, unrelated private-schema functions, wrong extension-function
ownership, schema PUBLIC/runtime grants, role-assumption paths, Auth-table denial,
RLS-protected reads/writes and inability to disable RLS. Test-only grants/DDL are
never part of the proposed migration or applied to Neon.

The previous broad zero-PUBLIC-function assertion is replaced by precise ownership,
extension-membership and effective-boundary checks; application denial remains strict.
Neon installation remains unexecuted and still needs fresh read-only preflight and
explicit approval. Any unexpected provider owner/version/object inventory stops the
transaction; never alter provider objects or bypass a guard to make it pass.

Reference: [PostgreSQL trusted-extension ownership](https://www.postgresql.org/docs/18/sql-createextension.html),
[schema privilege limits](https://www.postgresql.org/docs/18/ddl-schemas.html).

Before execution approval: review exact candidate and runner hashes, extension
installation/tracking scope, live fresh read-only preflight and recovery procedure.
Embedded PostgreSQL is version 18.6 with btree_gist 1.8. No Neon provider installation
or real multi-session test is claimed by offline fixtures. Live preflight requires
available/uninstalled btree_gist with default version 1.8; no provider setting is
modified to make it pass.

Before activation: DL-P1-022 keys/verifier/session bridge, restricted Auth role,
actual role/ceiling grants, login/email/origin/session settings, audit audience/
retention, first-admin/recovery authority, lifecycle locks and atomic invitation/
grant/audit functions. Package B/TEMP remains separate; its empty-schema guard needs
review if schema comes first. All founder business-policy decisions stay pending.

Sources: [PostgreSQL exclusion constraints](https://www.postgresql.org/docs/18/rangetypes.html),
[Neon btree_gist](https://neon.com/blog/btree_gist),
[numeric special values](https://www.postgresql.org/docs/18/datatype-numeric.html).

## P1-T03D file inventory

- .gitattributes
- src/lib/db/schema.ts
- src/lib/validation/identifiers.ts
- src/lib/validation/unit-area.ts
- src/lib/demo/buildings.ts
- src/components/buildings/buildings-workspace.tsx
- db/migrations/0000_p1_foundation_candidate.sql
- db/migrations/0001_p1_security_deny_candidate.sql
- db/migrations/meta/0000_snapshot.json
- db/migrations/meta/0001_snapshot.json
- db/migrations/phase1-package.json
- db/migrations/README.md
- scripts/phase1-migrations.ts
- scripts/lib/phase1-migration-package.ts
- scripts/lib/function-security.ts (P1-T03F)
- tests/database/identifier-vectors.ts
- tests/database/migration-blockers.test.ts
- tests/database/migration-runner.test.ts
- tests/database/extension-security.test.ts (P1-T03F)
- tests/database/schema.test.ts
- docs/02-management/LOCAL_DATABASE.md
- docs/02-management/DEVELOPMENT_TRACKER.md
- docs/02-management/security/phase1-auth-schema-preparation.md
- docs/02-management/security/phase1-migration-approval-package.md

No dependency or approved-decision changes were made in P1-T03D. Other existing
dirty files belong to earlier tasks and were preserved.
