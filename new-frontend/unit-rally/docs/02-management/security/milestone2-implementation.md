# Milestone 2 — local authentication and security implementation

**Current continuation:** [Milestone A](milestone-a-activation-package.md) adds concrete
provisioning/ownership adapters, revocation and consolidated transaction preparation.
Historical gaps below are superseded only as that guide explicitly records.

**Milestone 2B supersession:** see [milestone2b-activation-package.md](milestone2b-activation-package.md)
for now-implemented email/password/reset, invitation enrollment and atomic acceptance,
current SQL hashes/guards and remaining activation gates. This document preserves
Milestone 2's historical disabled-method state; getAuth is still inactive.

Status: LOCAL/OFFLINE IMPLEMENTATION, NOT REMOTE ACTIVATION. The founder authorized
local application code, UI, tests and candidate SQL only. Milestone 1 remains the
latest live Neon evidence: 22 deny-only tables, runtime NOLOGIN, no business data.
No connection to Neon or remote SQL operation occurred in Milestone 2.

## Implemented behavior and boundary

- auth-factory.ts instantiates pinned Better Auth with the actual Drizzle adapter,
  explicit private four-table mapping and adapter transactions. HTTPS origin,
  nonempty 32+ character secret and explicit positive session settings are required;
  no settings/credential defaults are silently selected. Cookies are Secure,
  HttpOnly, SameSite=Lax; cookie session cache/account linking/social login disable.
  Public signup path disables; user/account creation and update and session creation
  hooks return false. No invitation/provisioning bypass or login method is enabled.
- runtime.ts deliberately returns null. No environment variable or owner fallback
  activates it. A future reviewed restricted Auth pool, per-checkout transport/role
  checks and approved login/onboarding method must replace this interlock explicitly.
  database.ts prepares a fresh restricted Auth client per operation with verified
  TLS/channel binding, strict role attributes and no effective table/column access
  outside the four Auth models. It remains unused; no socket opens on module import.
  Live connection tests and exact configuration/activation remain pending.
  The factory is dependency-injected for offline testing; passing an arbitrary DB
  adapter is not a production authorization boundary.
- GET /api/auth/get-session and POST /api/auth/sign-out are the ONLY routed SDK
  endpoints. Every other path, including public/implicit signup and account linking,
  returns 404. Allowed paths return 503 while inactive, with no-store responses.
  SDK origin/CSRF checks stay enabled. No provider/raw database errors are returned.
- /login explains invitation-only access and pending activation without accepting
  passwords or implying accounts exist. /secure resolves a fresh verified session
  server-side or redirects to /login. Auth alone grants no company workspace.
  Logout UI handles pending/failure/success without claiming an unconfirmed logout.
  Existing dashboard and building routes remain clearly disconnected demo surfaces.
- session-contract.ts requires a fresh SDK database lookup with disableCookieCache
  and disableRefresh, verified email, matching user/session subject and unexpired
  session. A process-private WeakSet prevents plain objects/request IDs from being
  passed directly to context signing as verified principals. It is a server-module
  capability boundary, not protection against compromised trusted server code.
- authorization.ts evaluates canonical permissions on current trusted repository
  snapshots: active profile/company/membership, effective/revoked grants paired with
  exact company/property scope and company-only administration. No role defaults
  are seeded. Existing permitsDelegation enforces explicit allowed roles/permissions,
  actor permissions and target scope, with no self or administration escalation.
  These evaluators are not HTTP evidence consumers or a substitute for database RLS.
- invitations.ts issues random 256-bit capabilities and stores purpose-separated
  SHA-256 digests. Acceptance requires a verified principal, exact recorded recipient
  match, expiry and unconsumed/unrevoked state. The transaction adapter must lock the
  invite, reauthorize its STORED inviter/role/ceiling intent, then consume/grant/audit
  together. No production adapter, endpoint, email sender or account provisioner
  exists. Exact email matching is conservative; canonicalization needs approval.

## Proposed identity/RLS contract and implemented offline candidate

identity-context.ts signs exact UTF-8 JSON-array bytes with HMAC-SHA256. Fields are
version, key ID, verified Auth subject/session ID, requested company, canonical
permission, database, backend PID, full transaction ID, issued/expiry seconds and
256-bit nonce. No browser identity or permission claims are accepted. Expiry is
bounded by configured lifetime and verified session expiry. Keys never enter UI.

transaction.ts uses one restricted client/transaction, fixed search_path, verifies
each checkout, obtains PID/xid, binds parameterized transaction-local context/MAC
and requires a positive database authorize result before calling trusted domain
code. Errors destroy the client; uncertain COMMIT never retries or claims rollback.
No pool/client is exposed to HTTP callers, and there is no production caller yet.
Drizzle domain services must bind to this SAME handle, never a global db instance.
The acquisition/verification injection points are not a finished production pool.

milestone2-security-candidate.sql is separate from the applied Drizzle journal.
It contains an unconditional execution interlock INSIDE its transaction and must
NOT be run manually. Even a client continuing after errors stays in an aborted
transaction, preventing subsequent candidate DDL.
Only isolated tests remove that interlock. It proposes, in one transaction:

1. Two new NOLOGIN/NOBYPASSRLS roles: unitrally_auth_runtime and
   unitrally_policy_owner. Temporary migration-owner SET authority permits ownership
   assignment; it is revoked before COMMIT. Provider creator ADMIN-only membership
   may remain, as in the original runtime role. No application role can assume others.
2. Private unitrally_security and unitrally_crypto schemas, pgcrypto 1.4, protected
   empty context_keys table and one fixed-search-path security-definer authorize
   function owned by non-bypass unitrally_policy_owner. Explicit SELECT policies
   grant that NOLOGIN helper role only the authority/session/ancestor evidence it
   needs; no generic SQL/data-returning gateway. No key material is provisioned.
3. Authorize verifies exact key validity, full MAC, expiry/max lifetime, database,
   PID/xid and action/company binding. It directly checks current Auth session/user,
   immutable profile issuer/subject, active company/membership, effective grants,
   permission catalog and active building/block/floor ancestors. Unsupported actions
   deny. Invalid/absent context and all database errors return false.
4. Runtime SELECT only on properties/blocks/floors/units with company/property-aware
   read policies. No operational writes, audit/grant/membership mutation permissions,
   new credentials, Package B or changes to existing FORCE RLS. Tenant predicates
   depend on verified context; unsigned GUCs confer nothing.
5. Auth role USAGE and SELECT/INSERT/UPDATE/DELETE on ONLY four Auth tables with
   role-specific policies. It cannot access business tables or context keys. This
   credential is an identity/session authority and must remain separate from the
   business runtime/signing environment; compromise can create Auth identities but
   cannot grant company membership. No PUBLIC policy/grant is proposed.

The helper checks LIVE rows on each statement, not session permission claims.
READ COMMITTED statements after committed revocation deny. A single statement can
finish on its earlier snapshot; this cannot recall bytes already read. Writes are
deliberately unavailable: stable row/authority lock ordering, revocation serialization,
atomic audit writer and concrete domain functions remain separate review work.
The invitation adapter tests demonstrate orchestrator rollback, not an implemented
live database invitation activation function or concurrent acceptance proof.

## Security limits and required review

DL-P1-022 remains PROPOSED. HMAC key custody, secure per-environment provisioning,
rotation/overlap/incident revocation and max-lifetime values need review. The SQL
comparison visits all 32 bytes with no early exit, but PL/pgSQL is NOT a proven
constant-time cryptographic comparison primitive; independent timing/crypto review
or a vetted native replacement is required before activation. A signer, Auth
authority, privileged operator or provider compromise remains a trust boundary.
Database keys are inaccessible to runtime/Auth SQL, not to the trusted owner.

pgcrypto 1.4 and helper ownership/grants must receive fresh Neon read-only capability
and exact ACL verification before an execution package is approved. No extension
member ownership/ACL should be rewritten. Offline PG18 tests are not proof of Neon
provider behavior, role administration under a real session operator, native timing,
real pool reuse or multi-session concurrency. Do not use the historical Phase 1
runner to apply this candidate or add it to the already executed batch.

## Exact remaining approval/actions

- Confirm login method and verified ownership/recovery mechanism, email delivery,
  HTTPS origin, session/invitation expiry/rate limits and first-admin/recovery authority.
  Then implement method-specific login and explicit invitation provisioning; never
  enable generic signup or weaken create-user hooks to make onboarding work.
- Review/approve DL-P1-022 including cryptographic comparison/key custody, issuer
  namespace unitrally:better-auth, session authority and concurrency/lock contract.
- Confirm real operational role grants, staff delegation ceilings and any
  multi-company eligibility. Synthetic explicit fixtures confer no live approvals.
- Review revised Package B against the now-populated schema, consumer impact and
  current baseline. Current runtime adapter still denies effective TEMP; no bypass.
- Prepare a NEW guarded migration manifest/runner with exact target, SQL hashes,
  role/schema/extension preflight, ownership/provider baseline and postconditions.
  Separately authorize its remote grants/policies/roles/extension/table operations.
  No SQL in this candidate is currently authorized for remote execution.
- Separately authorize secure key provisioning and restricted role login/credential
  activation after review. Never reuse DATABASE_URL_DIRECT/owner for either adapter.
- Implement/review atomic domain audit/activation functions and test real restricted
  sessions on Neon: cross-tenant/property, revoked session/grants, raw SQL spoofing,
  pooled transaction replay/rollback, key rotation and independent concurrent writes.

## Reproduction and sources

Run npm run check, npm run db:check, serial tests/database suite, npm run test:demo
and CI=1 npm run test:e2e. New tests live in tests/database/milestone2.test.ts and
tests/e2e/auth.spec.ts; all database test writes are in-memory synthetic fixtures.
No new dependency is required. Secret names in .env.example are commented future
activation examples only; the disconnected demo requires no credential.

Checked against the pinned SDK and official [Next.js integration](https://better-auth.com/docs/integrations/next),
[session management](https://better-auth.com/docs/concepts/session-management),
[options](https://better-auth.com/docs/reference/options) and
[PostgreSQL pgcrypto](https://www.postgresql.org/docs/18/pgcrypto.html).
