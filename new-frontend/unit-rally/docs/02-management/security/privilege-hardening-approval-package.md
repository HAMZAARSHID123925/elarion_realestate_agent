# P1-T02I — Separate privilege approval packages

Neither package is approved or executed. Old combined P1-T02H hash is obsolete for
future approval. Target: damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb,
direct operator neondb_owner. Always execute FULL guarded files, not fragments.

## Package A — application-only, ready for explicit approval

File: runtime-role-hardening.sql. One BEGIN / fixed SET LOCAL path and timeouts /
guarded DO / COMMIT boundary. Sole ordinary ACL changes proposed:

```sql
REVOKE ALL ON DATABASE neondb FROM unitrally_runtime;
GRANT CONNECT ON DATABASE neondb TO unitrally_runtime;
REVOKE ALL ON SCHEMA public FROM unitrally_runtime;
GRANT USAGE ON SCHEMA public TO unitrally_runtime;
```

The fixed loop expands ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner REVOKE ALL
FROM PUBLIC, unitrally_runtime once globally for TABLES, SEQUENCES, FUNCTIONS,
TYPES, SCHEMAS, LARGE OBJECTS, and additionally IN SCHEMA public for TABLES,
SEQUENCES, FUNCTIONS, TYPES. Ten commands affect future objects of this actual
application creator in this database. New creators need separate hardening.

Current expected delta: explicit runtime CONNECT/schema USAGE added without grant
option; implicit PUBLIC function EXECUTE/type USAGE removed from future application
defaults; other default-deny states retained. Provider defaults/rights, ownership,
memberships and database PUBLIC CONNECT/TEMP/schema PUBLIC USAGE stay identical.
Runtime remains NOLOGIN/NOBYPASSRLS with TEMP=true through PUBLIC. A asserts
database PUBLIC ACL equality and unchanged runtime TEMP, not TEMP denial.

Safe incremental preparation while runtime is inactive and business access disabled;
NOT full runtime security completion. Do not weaken the adapter TEMP gate. No
tables, credentials, Auth, policies, provider-role changes or application DML grants.

## Package B — separate database-wide PUBLIC TEMP decision

File: database-public-temp-hardening.sql, independent guarded transaction. Its ONLY
persistent operation is:

```sql
REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC;
```

Require A's effective global/schema default denial and explicit CONNECT/USAGE first.
Capture all default ACLs and non-TEMP PUBLIC rights; assert unchanged afterward,
plus provider/operator privilege preservation and runtime TEMP denial. Both files
require an empty application database; review again if schema work happens first.

Three known login identities cloud_admin/neon_service/neondb_owner retain TEMP
independently through superuser/direct/inherited ACLs. neon_superuser is NOLOGIN
with independent TEMP. No current login identity was found dependent solely on
PUBLIC TEMP. Runtime, token_roles and sixteen pg_* NOLOGIN roles are PUBLIC-dependent
as role identities. This is potential access, not proof that a service uses TEMP.
Existing/future SET ROLE contexts may have different rights from original logins.
Do not alter these roles or assume token_roles purpose.

Observed sessions excluding inspector: cloud_admin client backend and pg_cron
launcher in postgres, none in neondb. No query texts were inspected. A launcher in
another database does not establish a neondb dependency. Catalogs cannot rule out
dormant jobs, external scripts, future logins or provider dependencies. Founder/
operator must confirm consumer scope and investigate token_roles/provider TEMP
requirements if needed. This uncertainty gates B, not A. No per-role DENY can
override PUBLIC. B is not approved just because provider admins retain TEMP.

## Exact execution and verification order — after respective approvals

1. Recompute hashes; obtain explicit approval for each exact file/scope separately.
   First-role approval authorizes neither. Verify target/operator and exclusive
   change window. Capture exact database/schema/default ACL inventories.
2. Fresh READ ONLY runtime-role-verification.sql then runtime-role-negative-tests.sql.
   Compare roles/memberships/ownership/empty objects, provider two-record/nine-grant
   baseline and consumers. Stop on changed or inaccessible evidence.
3. Execute A ONLY through stop-on-error runner, using its full transaction boundary.
   Any error: ROLLBACK/close/STOP, never continue automatically to B.
4. Independent read-only post-A connection: same identity/roles/provider defaults;
   zero effective PUBLIC/runtime app-default entries; explicit runtime CONNECT/USAGE
   only; unchanged PUBLIC database ACL and TEMP=true; no new objects. Record A only.
5. B requires its own consumer-impact approval, refreshed preflight and hash.
   Its guards require verified A state. Never chain approvals or transactions.
6. Independent post-B verification: all default ACLs unchanged, only PUBLIC TEMP
   removed from database ACL; runtime TEMP=false; provider privileges identical.
   Preserve NOLOGIN; credential/schema/identity work remains outside both approvals.

Useful exact queries inside BEGIN READ ONLY with trusted search path:

```sql
SELECT rolname,rolcanlogin,rolbypassrls,rolinherit,rolcreaterole,rolcreatedb
FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime';
SELECT pg_catalog.has_database_privilege('unitrally_runtime','neondb','TEMPORARY') AS runtime_temp;
SELECT datacl FROM pg_catalog.pg_database WHERE datname='neondb';
SELECT nspacl FROM pg_catalog.pg_namespace WHERE nspname='public';
SELECT pg_catalog.pg_get_userbyid(d.defaclrole) AS creator,d.defaclnamespace,
       d.defaclobjtype,d.defaclacl
FROM pg_catalog.pg_default_acl d ORDER BY d.defaclrole,d.defaclnamespace,d.defaclobjtype;
```

Use full verification file for global+schema defaults including implicit acldefault.
No stored ACL row does not mean deny. Compare inventories, not only counts.

## Failure, unknown outcomes and narrow recovery

Before commit, ROLLBACK on any mismatch. Commit timeout/disconnect is UNKNOWN:
reconnect read-only and reconcile, never blindly retry, repair or assume rollback.
Conditional repeats require fresh matching state and approval scope. Stop on new
objects, provider drift, concurrent operators or missing evidence.

After commit, recovery writes need separate approval. Keep NOLOGIN/business access
disabled. Use exact captured pre-state to review a guarded inverse transaction;
never alter provider grants, remove roles, DROP OWNED, CASCADE or reset.

For CURRENT baseline ONLY, potential A inverse removes the new explicit runtime
CONNECT/USAGE and restores neondb_owner global PUBLIC EXECUTE on FUNCTIONS and
USAGE on TYPES without grant option. Validate the full pre-A effective/default
inventory afterward. Do not guess inverses for changed creators/pre-state. PUBLIC
CONNECT/USAGE was never removed by A. Re-review if any schema work has occurred.

For B ONLY, potential inverse is GRANT TEMPORARY ON DATABASE neondb TO PUBLIC,
without grant option, ONLY if exact captured pre-B baseline and approved recovery
scope require it. This is not a standing blanket-grant permission or error workaround.

## Runnable tests and Phase 1 gates

Now: read-only flag/membership/ownership/ACL/default/capability queries and offline
scope tests. Existing-object denials are VACUOUS while fixture count=0; no login
credential is needed or authorized. After A, verify TEMP still present; only after B
verify TEMP denial. Do not call A fully hardened because other checks pass.

H02–H16 actual forbidden DML/DDL, SET ROLE, tenant isolation, signed identity,
replay/revocation and audit tests need separately approved isolated fixtures and
real restricted sessions. Do not run them now or use BYPASSRLS operator results
as proof of runtime RLS. H17/H18 transactional preservation/repeatability tests
also remain unexecuted; only their read-only inventories run now.

Recommend independent A approval while resolving B consumer impact. Prepare Phase 1
schema/constraints/identity/RLS/audit and two-company tests offline; no migration is
authorized. Resolve B and pending Auth/identity decisions before runtime activation.
Do not execute schema under A approval or silently bypass candidates' empty-state
guards if schema delivery occurs first.
