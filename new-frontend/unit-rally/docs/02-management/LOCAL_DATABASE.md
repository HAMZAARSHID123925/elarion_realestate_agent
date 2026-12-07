# Neon development database — P1-T02

## Current P1-T03F extension-ownership correction

P1-T03E found that trusted extension functions belong to the bootstrap superuser,
not the NOSUPERUSER migration operator. The current 0001 removes the unauthorized
extension-function REVOKE. It preserves private schema denial and every application
RLS/audit/table/function denial. Ownership-aware verification accepts only pinned
btree_gist 1.8 invoker C members with bootstrap ownership and expected ACLs; it
rejects unrelated functions, extra grants and runtime schema/role-assumption access.
See [the current approval package](security/phase1-migration-approval-package.md),
section “P1-T03F — trusted extension ownership and effective access”. Exact revised
hashes remain PROPOSED_NOT_APPROVED in db/migrations/phase1-package.json.

PUBLIC EXECUTE on provider-managed extension routines is not revoked or confused
with application access. Runtime lacks extension-schema USAGE/CREATE; application
functions independently deny effective EXECUTE. Native index machinery may invoke
trusted extension support routines without granting company-data access. Never
reuse privileged sessions/prepared plans for runtime or alter managed ownership.
Non-superuser embedded PG18.6 regression evidence does not authorize Neon writes.
Fresh read-only preflight and explicit package approval are still required; no
runtime credential/Auth/Package B activation is included.

## Current P1-T03D correction package — 2026-10-28

The latest offline migration package and operator/recovery procedure are documented
in [security/phase1-migration-approval-package.md](security/phase1-migration-approval-package.md).
This supersedes historical candidate normalization/overlap/audit/runner limitations
below, without changing founder policies or authorizing execution. Exact hashes are
in db/migrations/phase1-package.json; --plan is offline and never reads .env.local.
Both candidates remain unapplied. The proposal now includes private btree_gist and
transactional Drizzle tracking initialization, requiring explicit approval together
with both SQL files. No permissive RLS, credentials or application grants are added.

Use `npx --no-install tsx scripts/phase1-migrations.ts --plan` for local inspection.
--preflight/--reconcile are read-only network operations for a separately requested
operator check; --execute remains prohibited until explicit founder approval of the
exact package and recovery plan. Do not substitute drizzle migrate/push. Ordinary
application code still uses DATABASE_URL only and cannot fall back to migration access.

Normalization uses explicit Unicode edge trim, NFC and shared ASCII/selected Latin
case pairs plus an uncased Urdu whitelist; unsupported identifiers reject clearly.
Area is finite positive when supplied. Composite audit/provisioning tenant FKs and
native temporal grant exclusions fix the P1-T03C integrity defects. No unrelated
business requirements or decision statuses changed; activation gates remain pending.

## Historical P1-T02 baseline

The founder replaced Supabase PostgreSQL with Neon on 2026-10-27 (DL-P1-019). Docker and Supabase CLI are not prerequisites. This guide supersedes the earlier local-stack recovery plan. The Next.js application runs locally; its approved disposable development database will be remote. P1-T02C verified read-only connections; the founder subsequently confirmed the exact disposable development target. At that historical checkpoint no schema/data/role write or reset had occurred. Later role/Package A execution evidence is recorded in DEVELOPMENT_TRACKER.md; P1-T03D above governs the current unapplied schema package.

## Prepared local tooling

Node 24 / npm 11; pinned Drizzle ORM, pg, server-only, Drizzle Kit, tsx and pg types. `src/lib/db/client.ts` is an unused server-only factory, not an authorized business gateway. It creates no connection on import; no route imports it. Node runtime only. Drizzle provides typed queries/interactive transactions; SQL constraints/RLS/functions remain reviewed migration responsibilities.

Commands from the repository root:

```powershell
npm ci --offline=false --cache .npm-cache
npm run test:db-config
npm run db:generate
npm run db:check
npm run check
```

The first installs lockfile dependencies. Tests are offline parser checks, not connectivity/RLS tests. Generation/check inspect local schema/migration artifacts only. Empty schema intentionally declares no business tables. No migrate/push/reset/seed command is exposed. Do not infer permission to invoke raw Drizzle write commands.

## Required environment and target verification

Local setup (2026-10-28): `npm run env:setup` exclusively creates `.env.local`
from the empty commented template and preserves any existing file. Paste pooled
DATABASE_URL and unpooled DATABASE_URL_DIRECT privately there; see README's
configuration steps. Next.js loads the file server-side. Optional `npm run env:check`
loads it with Node and validates syntax offline without revealing values or
connecting. Missing values do not block demos/builds. Process variables take
precedence. Setup does not verify a target or authorize database use. Duplicate TLS
options and unsupported URL overrides are rejected. No future API names are active.

`.env.example` contains names only: DATABASE_URL (pooled runtime role) and DATABASE_URL_DIRECT (direct migration role). No browser variables. Put actual credentials only in ignored local environment files or secret management; do not paste them into chat, logs, screenshots or tracker. No env file is automatically loaded by the offline Drizzle config. The application factory uses server process environment when eventually called.

Before any connection, the founder/operator must identify or explicitly authorize a dedicated disposable Neon database/branch with synthetic data only. Confirm project/branch/endpoint/database identity in the Neon console; verify it is neither production nor staging, parent/branch relationships do not expose real customer data, and credentials map to the expected roles. Record non-secret identity/approval separately. An environment label or hostname suffix alone does not prove disposability. No paid plan or infrastructure creation is authorized.

Supply pooled and direct URLs independently from the verified target. The P1-T02D adapter below accepts reviewed sslmode/channel_binding input while enforcing verified TLS through explicit driver fields. URL syntax is not target authorization. Runtime factory requires unitrally_runtime and checks privileges; owner URLs are for separately approved direct/admin work only.

After target authorization, a separate read-only connectivity check should verify server/database/role identity, TLS, expected endpoint and pg_catalog role flags without logging raw driver errors or connection URLs. This task does not connect because no target has been verified. Migration config intentionally has no credentials. A direct-URL migration runner is deferred until explicit approval of first remote schema write, target verification and reviewed SQL; do not substitute a connection environment variable as approval.

## Safe migration and reproducibility workflow

1. P1-T03 authors reviewed Drizzle tables plus custom SQL for composite constraints, FORCE RLS, least-privilege roles, signed identity verifier, transaction functions and atomic audit. No business migration now.
2. Generate locally, inspect SQL/snapshots and run offline checks. Generation is not application. Never use push to bypass review.
3. Verify the disposable target and receive explicit first remote schema-write approval covering SQL, role setup and intended branch/database. Configure separate direct migration identity using DATABASE_URL_DIRECT only in the approved runner. Application credentials cannot migrate.
4. Apply reviewed versioned SQL using a migration journal and bounded transactions. Record sanitized evidence. Failure recovery uses reviewed corrective SQL; do not reset a shared/unknown database.
5. Reproducibility requires applying the same reviewed history and synthetic fixtures to two separately verified clean disposable targets, then comparing schema/migration history and test results. Creating/recreating/resetting branches is an external write requiring its own authorization. No automatic destructive reset is provided.
6. Run pg-based database integration tests under real restricted roles; rollback per-test fixtures. Test harness must refuse unknown target/role, require dedicated disposable-target verification, and serialize against other development users. RLS coverage must not run only as owner. pgTAP is optional after Neon extension support is verified, not assumed.

See [Neon connection guidance](https://neon.com/docs/connect/connect-from-any-app) and [Drizzle offline generation](https://orm.drizzle.team/docs/drizzle-kit-generate). Architecture section 4 and DL-P1-022 define the proposed identity bridge: signed context verified in DB, same-transaction queries, fresh membership/scope checks; bare SET/set_config is insufficient. Auth selection and verifier review remain gates.

## Synthetic fixture strategy — plan only

No executable fixtures, roles, users or tables exist yet. Fixtures are explicit test grants, not approved customer role defaults. Stable companies: A `10000000-0000-4000-8000-000000000001`, B `10000000-0000-4000-8000-000000000002`. Plan A1/A2 buildings in A, B1 in B; separate Admin A/Admin B; Manager A1 with no A2/B1 access; mixed-scope member with different explicit permission sets at A1/A2; A1 delegated manager with explicit ceiling; suspended/revoked users; unrelated authenticated user and anonymous context. Use fixed test clock/dates, deterministic IDs and reserved example.test emails; no external delivery, passwords, customer data, CNIC, financial records or attachments. Actual multi-company staff policy remains pending.

P1-T03 tests: foreign-company list/detail/write denial, same-company unassigned property denial, mismatched-parent rejection, no cross-scope permission union, unknown permission denial, revoked membership denial, forged/expired/scope-modified context and unsigned GUC rejection, pooled-connection reuse after rollback, prohibited owner/role bypass and mutation/audit rollback. Authenticated API tests follow Auth selection. Seed/test setup privilege is distinct from the role being tested. No seed of production data, no fixture data in production migrations.

## Completion state

Offline tooling and historical read-only connectivity are verified. The target is founder-confirmed for disposable development/testing. Real RLS, role provisioning, schema/fixture execution and clean-target rebuild evidence still require exact write approval and reviewed security implementation. No schema/data/role changes have occurred.

Drizzle Kit currently has four moderate development-only audit findings in its
transitive esbuild-kit/esbuild chain. Production-only audit reports zero findings.
Do not expose Drizzle Studio or an esbuild development server; upgrade the tooling
when a compatible stable fix is verified. No forced downgrade is applied.

## P1-T02D — secure access preparation (2026-10-28)

Status: LOCAL PREPARATION ONLY, no remote SQL executed. The founder confirmed
project damp-sun-42828904 / branch br-solitary-dawn-b400xlnv / database neondb as
DISPOSABLE DEVELOPMENT AND TESTING. This resolves target identity/purpose only;
it authorizes no role creation, schema write, migration or reset. Earlier setup
sections are historical where this section explicitly revises their TLS/status text.
P1-T02C already verified read-only connectivity; this task does not reconnect.

### Connection adapter and runtime boundary

The previous validator used an overly narrow URL allowlist. Installed pg 8.23.1
supports enableChannelBinding and selects SCRAM-SHA-256-PLUS when TLS and a PLUS
offer are present; its default behavior can fall back to non-PLUS SCRAM. Its URL
parser also has libpq-compatibility switches that can weaken require-mode TLS.
Source inspected: node_modules/pg/lib/client.js, crypto/sasl.js and
pg-connection-string/index.js; dependency contract is regression-tested.

Accepted input: postgres/postgresql protocol, Neon pooled application vs unpooled
direct host, credentials/database, port 5432/default, exactly one sslmode=require
or verify-full, and optional single channel_binding=require or prefer. Disabled,
unknown, duplicate and file-based SSL overrides are rejected. Encoded credentials
are parsed privately. readConnectionOptions never returns a connectionString:
it constructs explicit host/user/password/database fields, rejectUnauthorized=true,
TLS servername and enableChannelBinding=true. Thus require input is deliberately
UPGRADED to certificate AND hostname verification; no callback disables hostname
checks. No environment file changed.

When binding=require, the pool's pinned Client observes the server SASL offer and
its pre-handoff verify hook denies missing PLUS or unauthorized TLS. Successful
PLUS selection follows the inspected pg algorithm; tests lock that assumption to
8.23.1. No business query is handed out on failure. This uses pg authentication
events: review on any driver upgrade, and integration-test actual proxy/handshake
negotiation after role provisioning. Prefer/default mode enables binding when
available while retaining mandatory verified TLS. Offline tests do not demonstrate
a live handshake or role catalog preflight.

The unused server-only factory accepts only DATABASE_URL with username
unitrally_runtime, never DATABASE_URL_DIRECT or an implicit owner fallback. Before
handing out each new connection, a catalog-only pg Pool verify hook denies
superuser, BYPASSRLS, replication, database/role creation, database ownership,
role memberships, relation ownership and effective schema/database CREATE or TEMP
privileges. These checks complement SQL grants, not authenticated authorization.
Current owner URLs pass syntax checks but are intentionally rejected for runtime
factory creation. The dashboard and mock workspace never create this factory.

### Restricted role / ownership SQL — PROPOSED, NOT EXECUTED

Review candidate: [security/restricted-runtime-role.sql](security/restricted-runtime-role.sql).
It is outside db/migrations, not discovered by Drizzle and has no execution script.
The transaction refuses wrong project/branch/database/operator, nonempty user table
state or an unexpectedly privileged existing runtime role. It creates a LOGIN
unitrally_runtime with NOINHERIT/NOSUPERUSER/NOBYPASSRLS/NOCREATEDB/NOCREATEROLE/
NOREPLICATION and NULL password if absent. It preserves an existing password on
repeat execution; secure password provisioning/rotation is a separate approval,
never a SQL literal in Git. Idempotence is reasoned from guarded creation/repeated
grants; it has not been executed or proven against Neon.

Minimum privileges are CONNECT and schema USAGE only. PUBLIC CREATE/TEMP and
public-schema CREATE are revoked on this confirmed empty disposable database;
this affects other roles and must be approved as part of the exact SQL. Existing
public routine execution and future neondb_owner-created routine PUBLIC EXECUTE
are revoked. No blanket SELECT/DML/sequences or membership grants; no Auth schema
or secret access. Built-in pg_catalog functions remain accessible according to
PostgreSQL defaults, but are not a way to mint a valid identity signature.

Migration/admin access stays separate on DATABASE_URL_DIRECT, currently
neondb_owner. No runtime membership in that role or any migration/owner role.
Future dedicated migration ownership, if chosen, requires its own reviewed role
setup; future objects must be owned by the approved migration owner, not runtime.
ALTER DEFAULT PRIVILEGES applies to the ACTUAL object creator only, not all roles,
and not existing objects. Repeat hardening for each creator; do not auto-grant new
business tables/functions to runtime. Each future migration explicitly enables AND
forces RLS, defines USING/WITH CHECK, then grants only approved read columns or
EXECUTE on narrow transaction functions. Direct INSERT/UPDATE/DELETE on grants,
audit and sensitive business tables stays denied. UUID keys need no blanket sequence
grant. Any later sequence use is separately reviewed. SECURITY INVOKER views or
reviewed security-barrier projections must preserve caller scope.

A table owner normally bypasses RLS unless FORCE applies; superusers/BYPASSRLS
still bypass it. SET ROLE into those identities is forbidden. A SECURITY DEFINER
routine executes with its owner's privileges and can bypass caller RLS if its owner
can; use dedicated restricted NOLOGIN helper owners, fixed pg_catalog/approved
schema search_path, fully qualified objects, no attacker-controlled dynamic SQL,
no CREATE grants on helper schemas, explicit caller/action checks and EXECUTE only
on named reviewed signatures. REVOKE PUBLIC EXECUTE in the SAME migration
transaction as function creation. RLS cannot protect against a trusted migration
administrator who can change policies. These bypass boundaries are intentional
review gates, never ordinary application paths.

### Better Auth versus Neon Auth — recommendation, NOT provider approval

Sources checked 2026-10-28; features must be reverified before implementation.

| Requirement | Self-managed Better Auth + Neon | Neon Auth (Managed Better Auth) |
| --- | --- | --- |
| Invitation-only / no public signup | Explicit email/password disableSignUp; disable implicit signup on ALL enabled OAuth/plugins; server-only verified invitation provisioning required | Current authentication-flow docs say public signup defaults on and restricted signup support is coming; email verification alone does not satisfy no-public-signup |
| Company Admin invitations | Library organization invites exist, but UnitRally durable intent/grants/audit remain authoritative | Managed organization invites exist; not evidence of closed registration or UnitRally scoped authority |
| Restricted Manager delegation | Custom property service checks current own grants AND explicit ceiling at issue/acceptance; do not map provider org-admin directly | Same custom domain checks required; organization roles are not building-scoped ceilings |
| Verified recipient | Require verified email before activation, bind recipient to immutable identity, force stricter invitation verification | Verification/invite email supported; verify exact recipient semantics and account-link behavior in integration tests |
| Sessions / revocation | DB-backed sessions; disable cookie session caching for protected requests; query live session state and current membership on every action | Next.js SDK documents cookie cache default 300 seconds; require fresh authoritative session path and current DB grants; cached JWT role claims cannot grant access |
| Next.js / Drizzle | Official Next integration and PostgreSQL Drizzle adapter; developer owns patching, email delivery, abuse controls and Auth migrations | Official Next server SDK and managed neon_auth schema; does not grant permission to manage those tables with app Drizzle migrations |
| PostgreSQL RLS | Separate trusted transaction bridge required; raw pg role knows no HTTP identity | Data API can validate JWT and expose auth.user_id/auth.uid; this is not automatically available/secure on existing pg TCP connections |
| Solo-dev tradeoff | More operations, but control over the hard invitation boundary and acceptance hooks | Less Auth operation burden; closed-signup capability and hook/cache semantics need verified support first |

Recommendation: SELF-MANAGED BETTER AUTH for the current strict invitation-only
baseline, subject to explicit founder/provider approval and a pinned-version spike.
Do not install it now. Keep email/password signup disabled, pre-provision only via
restricted verified invitation workflow, and do not expose a global signup toggle
for invitation acceptance. Block alternate OAuth/magic-link/phone auto-creation
paths unless independently gated. Built-in organization plugins may be omitted to
avoid a competing role/grant source; if used, prevent their endpoints bypassing
UnitRally's per-building delegation, revocation, recipient and atomic audit rules.
Email delivery, session TTL, recovery/operator authority, cost/region and key custody
remain decisions. Library defaults are not approved UnitRally policies.

Primary references:
- [Better Auth options](https://better-auth.com/docs/reference/options)
- [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle)
- [Session/cache management](https://better-auth.com/docs/concepts/session-management)
- [Invitation verification](https://better-auth.com/docs/plugins/organization)
- [Neon authentication flow and Data API identity](https://neon.com/docs/auth/authentication-flow)
- [Neon organization plugin](https://neon.com/docs/auth/guides/plugins/organization)
- [Neon Next.js session caching](https://neon.com/docs/auth/reference/nextjs-server)
- [PostgreSQL RLS bypass behavior](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [pg TLS and URL configuration](https://node-postgres.com/features/ssl)

### Concrete trusted transaction identity proposal — NOT IMPLEMENTED

1. Auth boundary validates a server-obtained session cookie with live session state,
   expiry and verified identity. Browser user/company IDs are untrusted selectors.
   Resolve immutable external issuer/subject to internal profile UUID. A separate
   Auth adapter identity can read/write ONLY its Auth schema, never business roles,
   grants, RLS policies or verification keys; it has no BYPASSRLS. Never reuse the
   migration/admin credential for Auth.
2. Check out exactly one runtime connection and BEGIN. Obtain PostgreSQL backend
   PID and full transaction ID (pg_current_xact_id), plus a cryptographic nonce from
   trusted server code. The server-side signing boundary derives actor/session from
   verified session, NOT request fields, and resolves requested company against
   current membership. It signs exact canonical bytes containing version/key ID,
   actor UUID, session reference, company UUID, fixed purpose/audience, database,
   backend PID, transaction ID, nonce, issued-at and short expiry. Proposed max
   lifetime is 30 seconds (technical parameter still subject to review).
3. Use a purpose-specific HMAC-SHA256 key separate from Auth secrets, never in URLs,
   SQL text or caller-readable settings. Signing copy resides in server secret
   management; verification copy in an unexposed private schema owned by a separate
   NOLOGIN verifier owner. pgcrypto availability, permissions and constant-time MAC
   comparison must be verified in the reviewed migration/spike; do not fake this
   with caller-provided claims, equality timing assumptions or a public signing RPC.
4. Set the signed envelope with parameterized set_config(..., true) on the SAME
   transaction handle. This GUC is just a carrier, not authority. A narrowly granted
   verifier validates format/size/algorithm/key/version/MAC, exact db/PID/transaction
   binding, audience/purpose, issuance/expiry and session identity. Wrong/missing
   data denies, including direct SQL spoofing. Caller cannot choose an algorithm,
   read keys, insert a trusted context row or call any signing function in DB.
   A token copied after commit or onto another pooled backend/transaction fails.
5. Verifier checks live non-revoked session and immutable identity binding using a
   minimal private projection; no raw session token returned to runtime. For the
   recommended self-managed Auth, review an authoritative session projection, not
   only JWT expiry. Require active membership, role grants, property/delegation and
   active ancestors on every policy/function call. Company UUID signature selects
   scope, it does not grant it. No permissions are trusted from the token.
6. Policies call bounded verified-actor/has_permission helpers. Policy-reader helper
   owner may read only access catalogs/private session projection needed for checks;
   audit-writer helper owner only the minimum audited write path. Define explicit
   helper-role policies on FORCE-RLS tables; never give helpers BYPASSRLS or reuse
   migration owner. Prevent recursive policies via dedicated minimal private
   projections; review any broad helper read policy as a privileged surface.
7. Consequential mutations use narrow functions that recheck checks, acquire locks
   on membership/grant/delegation rows in a deterministic order and write mutation
   plus audit in one transaction. Revocations acquire conflicting locks on the same
   authority rows; later writes observe committed revocation under READ COMMITTED.
   Existing earlier snapshots/in-flight reads cannot be retroactively erased;
   subsequent requests must re-read authority, with no long-lived authorization
   cache or reusable materialized permission claims.
8. Commit/rollback clears transaction-local carrier; release the connection in
   finally, destroy it on protocol/rollback failure. No ordinary query escapes the
   bound transaction. Narrow bootstrap/invite-accept exceptions get separately
   verified purposes/functions, not an empty-membership bypass. Copied tokens remain
   sensitive capability material: do not log envelope, signing payload or keys.

Threat limit: a compromised trusted signing process or migration administrator can
forge/change authority. Separate key access from SQL-only credentials, isolate Auth
storage privileges, parameterize every query, and audit signing/key operations with
redacted metadata. This scheme protects against raw GUC/role spoofing and pooled
cross-request reuse; it is not a claim of security after total trusted-server
compromise. No implementation of this proposed bridge is included in P1-T02D.

### Security acceptance matrix (future isolated DB tests; NOT run remotely)

| ID | Test | Pass condition |
| --- | --- | --- |
| SEC-01 | Valid verified Admin + signed transaction context creates a same-company unit | Exactly one authorized mutation and audit commit; identity from verified session |
| SEC-02 | Delegated A1 manager issues/accepts allowed invitation | Exactly intended property grant once; current own permissions AND ceiling checked |
| SEC-03 | Use runtime credentials with raw SET of actor/company or unsigned JSON | No rows/mutations, cannot read signing key or mint trusted context |
| SEC-04 | Modify actor/company/audience/expiry/MAC, use unknown key/oversized/malformed payload | Fail closed without record existence or SQL trace disclosure |
| SEC-05 | Replay envelope on new transaction/backend, pool reuse after rollback | Denied; previous actor/context cannot leak |
| SEC-06 | Valid signature but revoked session/membership/property grant/delegation | Subsequent action denied; no stale token permissions |
| SEC-07 | Manager A1 attempts A2/B1, company role, self-grant, broadened role or delegation ceiling | Denied via SQL functions and direct DML; no partial grant/audit |
| SEC-08 | Runtime SET ROLE owner, create function/schema/temp object, disable RLS or read Auth sessions | Denied; PUBLIC/default grants do not reopen access |
| SEC-09 | Table SELECT and function calls with no context, anonymous identity or wrong company FK | Denied; USING/WITH CHECK/composite constraints tested |
| SEC-10 | Force audit error or race revoke/write; stale expected-version edit | Whole mutation rolls back; deterministic serialized outcome; safe conflict |
| SEC-11 | Runtime role flags, membership or ownership drift | Factory rejects before business query; no fallback to direct/owner URL |
| SEC-12 | Creator makes a new function/table in migration | PUBLIC function execute absent; runtime gets no implicit table grant; explicit RLS/grants reviewed before commit |
| SEC-13 | Repeat role SQL on approved clean disposable target | Same privileges, existing password unchanged; unexpected role/table state aborts transaction |
| SEC-14 | Bad TLS certificate/hostname or require-binding server without PLUS | No usable application connection, even when input sslmode=require |
| SEC-15 | Alternate public email/OAuth/magic-link/phone signup, wrong invite recipient or replay | No account activation/grant; invitation does not weaken global signup gate |

### Next write gate

Approve the Auth recommendation and trusted identity/key-custody design separately.
Review the exact role SQL, default/PUBLIC privilege effects, operator and recovery
plan. Request explicit permission to execute ONLY that bootstrap/role preparation
on the confirmed target before any role SQL or first schema migration. Provision
runtime credentials privately, verify role/transport behavior, then review a separate
Phase 1 schema/RLS/audit migration and its two-company tests. No write approval is
implied by this plan or founder target confirmation.

## P1-T02E — final security review and execution plan (2026-10-28)

**Verdict: NEEDS CORRECTIONS. NOT AUTHORIZED FOR EXECUTION.** This review supersedes
any suggestion above that the current candidate is ready to run. The SQL and
application code were inspected, not changed or executed by P1-T02E. Earlier test
results are historical evidence, not proof of live privilege enforcement.

### Review findings and required corrections

| ID / severity | Finding | Required resolution / acceptance |
| --- | --- | --- |
| E01 / High | `security/restricted-runtime-role.sql`, default privileges: runtime revokes are only `IN SCHEMA public`; a preexisting global runtime grant survives them. Schema-specific PUBLIC grants can likewise survive global PUBLIC revocation. | Inspect global AND per-schema `pg_default_acl` for every actual creator. Remove or reject unexpected grants at both levels; assert effective future privileges, including routine EXECUTE. A seeded global runtime grant or schema PUBLIC grant must make preflight fail, or be explicitly removed by reviewed SQL. |
| E02 / High | `src/lib/db/security.ts`, `assertRestrictedRole`: an empty object passes `Object.values(...).some(...)`. Static TypeScript types do not validate a query result. | Require exactly one row and all expected fields present as literal false, plus exact session/current role identity. Empty/partial/null/wrong-type results must deny. No claim that ordinary access can NEVER become elevated is justified yet. |
| E03 / High | `src/lib/db/client.ts`, Pool `verify`: checks only newly created connections. Reused connections can outlive privilege changes; a username alone cannot prove NOBYPASSRLS. Factory exports raw Drizzle access without an implemented identity transaction boundary. | Before any business integration, centralize checkout/transaction entry, revalidate role state there, prohibit role changes and direct/admin fallback, and destroy failed connections. Test a previously pooled connection after role drift and ensure no business query runs. Trusted administrators can always change privileges; enforce operator separation and monitor drift rather than promise resistance to administrator compromise. |
| E04 / Medium | SQL emptiness checks omit standalone sequences/types and other executable objects; `LIKE 'pg_%'` treats `_` as a wildcard. There is no fixed local search path. | Use an explicit reviewed inventory of allowed schemas/objects/extensions, inspect all user relations/routines/types and ownership dependencies, and compare actual catalog schema identities. Set a trusted local search path and qualify catalog references. Unexpected objects abort without silent cleanup. |
| E05 / Medium | NOINHERIT does not prohibit SET ROLE through membership; membership options changed in modern PostgreSQL. Runtime ownership checks cover only some object classes. | Reject every outgoing runtime membership, including SET/INHERIT/ADMIN paths and predefined roles; inventory role dependencies, settings and effective privileges. Inspect incoming memberships separately. The creating CREATEROLE operator's automatic administrative membership in the new role is an expected privileged surface, not runtime membership in the operator. Never grant runtime migration/verifier ownership or membership. |
| E06 / Medium | SQL is conditionally idempotent only while the user database remains empty, and PUBLIC revocation affects every database user. Roles are branch/cluster-wide, not confined to neondb. | Capture branch role/database consumers and exact ACL/default-ACL baseline. Separate inactive role creation from database-wide hardening and activation. Existing incompatible roles must abort rather than be repaired. Re-running after schema delivery must fail and require a new plan. |
| E07 / Medium | Required channel binding currently observes PLUS being offered and relies on pinned pg selection internals; no live handshake or restricted-role tests exist. | Keep strict certificate/hostname verification. Verify actual selected mechanism or prove the pinned driver's end-to-end behavior with positive/negative integration tests; offering PLUS alone is not a general authentication guarantee. Do not weaken TLS to make a test pass. |

PostgreSQL 18 supports the candidate role/ACL syntax. Neon documents SQL-created
restricted roles, whereas Console/API/CLI-created roles receive neon_superuser
membership: do not create this runtime role through those interfaces. Actual
Neon operator permissions, target settings, transaction rollback and idempotence
remain untested. A static compatibility review is not an execution PASS.

Ownership separation is sound in intent: migration owner owns business objects;
runtime owns none and has NOBYPASSRLS, no role memberships and no CREATE/TEMP.
The current candidate grants CONNECT/USAGE only, no business DML. Future migrations
must explicitly grant approved table/column access or narrow routine EXECUTE,
enable AND force RLS before exposing tables, and review views/functions individually.
Each actual object creator needs its own global/per-schema default-privilege review;
membership in an owner role does not apply that owner's defaults automatically.
Schema ownership and SECURITY DEFINER execution are privilege paths even without
BYPASSRLS. UUIDs do not require blanket sequence access.

Sources: [PostgreSQL 18 default privileges](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html),
[role creation and cluster scope](https://www.postgresql.org/docs/18/sql-createrole.html),
[Neon role creation](https://neon.com/docs/manage/roles),
[RLS bypass rules](https://www.postgresql.org/docs/18/ddl-rowsecurity.html).

### Final authentication recommendation — PROPOSED, NOT APPROVED

Recommend self-managed Better Auth with its PostgreSQL Drizzle adapter, persistent
server-validated sessions and a separately restricted Auth database role/schema.
This offers explicit control over invitation gates and verification hooks. It also
makes us responsible for security updates, email delivery, abuse controls, recovery
and session operations. Do not install or enable it under this review.

Disable public and implicit registration on EVERY enabled entry point. Registration
must occur only through a reviewed invitation acceptance/provisioning path; merely
setting disableSignUp and then exposing a generic privileged create-user endpoint
would defeat the policy. Verify email ownership before activation; bind acceptance
to the intended verified recipient, a single-use expiring invitation and current
inviter delegation/ceiling. Recheck and consume the invitation atomically with the
grant/audit; account creation is retryable and must not confer membership by itself.
Company Admin invites and explicitly delegated Property Manager invites use our
domain service, not library organization roles as business authority.

Use HTTPS Secure/HttpOnly cookies, reviewed SameSite/CSRF and trusted-origin/base-URL
settings, session rotation and server-side expiry/revocation. Disable session-cookie
caching for protected operations; never cache property permissions in cookies/JWTs.
A valid login does not preserve a revoked property grant. Keep raw Auth session
tokens inaccessible to the business runtime; review the authoritative live-session
projection and revocation consistency before accepting the bridge.

Neon Auth remains an alternative, not selected by choosing Neon PostgreSQL. Its
published authentication flow currently documents public signup by default with
restricted signup forthcoming. Managed organization invitations alone do not prove
UnitRally's no-public-signup or delegated-property rules. Re-evaluate documented
capabilities if they change; do not assert that all managed invitations are absent.

Sources: [Better Auth options](https://better-auth.com/docs/reference/options),
[sessions](https://better-auth.com/docs/concepts/session-management),
[Drizzle adapter](https://better-auth.com/docs/adapters/drizzle),
[organization invitations](https://better-auth.com/docs/plugins/organization),
[Neon authentication flow](https://neon.com/docs/auth/authentication-flow).

### Trusted identity/RLS contract and remaining proof obligations

Retain the signed transaction-envelope proposal above as a REVIEW GATE, not a
working security mechanism. Server verifies a fresh opaque session, maps immutable
identity, selects company through live membership, and signs canonical versioned
bytes bound to database, backend PID, full transaction ID, actor, non-bearer session
reference, audience, nonce and short expiry. Browser fields and unsigned GUCs never
establish identity. PostgreSQL validates the envelope and live session/membership/
scoped grants; policies enforce USING and WITH CHECK. All statements share one
checked-out pg transaction; transaction-pooling backend affinity must be tested.

Keep business runtime, Auth adapter, migration owner, verifier owner and audit
writer distinct. No public signing RPC; runtime cannot read/write keys, session
authority or grants, change helper code, SET ROLE into helpers, or bypass policies.
SECURITY DEFINER helpers require minimum-owning roles, fixed qualified references,
trusted search_path with pg_temp last, no untrusted schemas, bounded parameterized
SQL and explicitly revoked PUBLIC EXECUTE in the same migration transaction.
Every such helper and any owner view is a privilege-escalation surface requiring
review. FORCE RLS does not constrain superusers/BYPASSRLS, nor replace grants.

HMAC is conditional on a proven safe verifier and key custody: algorithm fixed,
canonical byte encoding, size/type limits, constant-time verification, key IDs with
bounded rotation overlap and an emergency rejection procedure. Do not implement a
hand-rolled SQL string comparison as cryptographic proof. Verify pgcrypto/runtime
capabilities first; if a sound verifier cannot be demonstrated, stop and review a
supported signature mechanism rather than weaken identity binding. Auth compromise,
signer compromise and migration-owner compromise remain explicit trust limits.

READ COMMITTED alone does not serialize revocation. Define stable authority rows
and a common deterministic lock protocol for both actions and revocations, with
fresh authorization after lock acquisition in a subsequent statement where needed.
Lock parent/version rows to cover grant insert/delete phantoms; avoid stale snapshots
inside a compound policy expression. The intended guarantee is: an action ordered
after committed revocation denies; an already authorized action may finish before
the revoker commits. In-flight reads cannot be recalled. Approve this contract and
prove it with two-session concurrency tests; reject a claim of instantaneous recall
of prior reads or transactions. Mutation and immutable actor audit commit together.

Additional required offline/isolated acceptance: malformed role rows deny; global
and per-schema default-grant fixtures cannot reopen access; runtime cannot use
SET ROLE, CREATE/TEMP, helper replacement or Auth/key reads; altered/replayed
envelopes deny across transaction/pool reuse; session/property revocation denies
the next operation; concurrent revoke/write obeys the stated ordering; audit
failure rolls back mutation. Existing SEC-01–15 remain requirements, not results.

### Operator checklist — proposed first operations, never execute this text automatically

1. Correct and independently review E01–E07, split role creation from hardening,
   record exact SQL SHA-256, operator and expected catalog postconditions. No
   existing candidate SQL is approved by this document. Obtain explicit founder
   approval for the exact first write and preauthorized failure/containment actions.
2. On a fresh verified direct TLS connection, perform ONLY read-only preflight:
   current_database/current_user/session_user/server_version, Neon project/branch
   settings, SELECT 1; compare to damp-sun-42828904 / br-solitary-dawn-b400xlnv /
   neondb and approved operator. Missing or inconsistent identity aborts. Reconcile
   settings with trusted Neon control-plane identity, not connection names alone.
   Inventory schemas, all user object classes/extensions, roles and membership
   options, databases/consumers, ownership dependencies, role settings, database/
   schema ACLs and pg_default_acl. Store only redacted non-secret evidence and exact
   ACL recovery baseline. Existing objects/roles or unexpected privilege state stop
   the operation for a new review; no cleanup, reset or silent adoption.
3. Smallest proposed first WRITE: in one explicit transaction on that direct
   connection, set a trusted local search path, repeat guarded target/operator and
   expected-state assertions, then create only an inactive restricted role:

   ```sql
   -- PROPOSED FRAGMENT ONLY: full target/state guards required; NOT execution approval.
   CREATE ROLE unitrally_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
     NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
   ```

   Assert attributes, membership direction and no ownership before COMMIT. Do not
   grant credentials, database/schema privileges, change PUBLIC/default privileges,
   or create tables in this first operation. NOLOGIN does not remove inherited
   PUBLIC privileges; this is an inactive placeholder, not a secured usable runtime.
   An existing role causes an abort until a separately reviewed resume path verifies
   its full state; do not use CREATE IF NOT EXISTS as an authorization substitute.
4. Separate READ-ONLY verification after commit: reconnect as operator, recheck
   target and role flags/ownership/membership; compare ACL/default ACL inventory to
   baseline (must be unchanged), and confirm no tables/migration journal entries
   were added. Record only identity/booleans/counts. Missing role, unexpected LOGIN,
   memberships or any extra change is a failed operation, not permission to continue.
5. Separate approval/transaction for corrected minimum CONNECT/USAGE plus narrowly
   reviewed PUBLIC/default-ACL hardening. Capture before/after privilege assertions
   and abort on drift. Review every actual creator and branch/database consumer.
   This is distinct from first role creation and from all schema migrations.
6. After guard-code corrections and privilege verification, separately approve
   private credential provisioning and LOGIN activation. Never paste passwords in
   repository SQL, shell arguments, logs or reports. Use an agreed secret-safe
   credential workflow. Set pooled DATABASE_URL to restricted runtime privately;
   retain direct/admin URL only for operator tooling, never as a fallback.
7. Separate restricted-runtime verification uses fresh pooled AND direct sessions
   with read-only catalog/SELECT 1 checks: same target, exact session/current role,
   strict TLS, NOBYPASSRLS, no elevated memberships/ownership, no CREATE/TEMP or
   unintended execution. Test failures/role drift offline or on a separately
   authorized isolated fixture; do not test prohibited writes on this target.
   No application business queries until the identity/RLS gate passes.
8. Only then request separate review and execution approval for the first Phase 1
   schema/RLS/audit migration, including two-company positive/negative tests. Auth
   choice and bridge approval block dependent schema activation, not the isolated
   inactive role placeholder. No migrations/seeds/resets are included in role approval.

### Stop conditions, recovery and approvals

- Any SQL error/assertion mismatch before commit: ROLLBACK, close connection, stop.
  Verify read-only that the role/ACL state matches baseline. Do not retry with
  weaker checks, force ownership, use a superuser fallback or run the old candidate.
- Timeout/disconnect at COMMIT: outcome is UNKNOWN. Reconnect read-only, reconcile
  role and ACL state with baseline and expected postconditions before any retry.
- After a committed inactive-role creation, leave it inactive while investigating.
  Drop only after explicit recovery approval and dependency review; never DROP
  OWNED, CASCADE, reset, delete a branch or remove unrelated data.
- Later hardening/activation failure: stop application DB access and use only
  preapproved containment (NOLOGIN/credential rotation/session termination if
  explicitly authorized). NOLOGIN/password rotation alone does not terminate
  existing sessions. Reconcile all pools and active sessions before resuming.
- Restore ACLs/default ACLs only from captured exact baseline through reviewed
  inverse SQL with approval; never blanket GRANT PUBLIC as a rollback. Preserve
  incident evidence without secret values. No recovery writes are authorized here.

Required approvals: exact revised role SQL/target/operator/recovery scope; separate
PUBLIC/default-privilege effects and credential activation; DL-P1-020 Better Auth
selection plus onboarding/recovery authority and session/email settings; DL-P1-022
identity verifier/key custody/rotation and revocation contract; exact later schema/
RLS/audit migration. Existing unrelated founder decisions remain unchanged.
**Readiness: NOT READY to execute the current SQL.** Correct/review the preparation
artifacts and guards, complete fresh read-only preflight and obtain explicit
first-write approval. No remote connection or write was performed by P1-T02E.

## P1-T02F — corrected offline security preparation (2026-10-28)

This section supersedes the executable-artifact descriptions in P1-T02D/E, not
their approval boundaries. All SQL remains unexecuted review material outside
Drizzle migrations. No credentials were read or changed in this task.

### Reviewed artifact boundaries and operator order

1. `security/runtime-role-verification.sql` is an independent READ ONLY inventory.
   Before any write, compare target/version/session operator, all branch database
   consumers, roles/membership options, schema ACLs, global AND schema default ACLs,
   objects/extensions and runtime dependencies against the reviewed baseline.
   A denied catalog query is a blocker, not permission to skip evidence. Verify
   control-plane identity independently; custom Neon GUCs alone are not proof
   against a malicious administrator. Save non-secret ACL evidence for recovery.
2. `security/restricted-runtime-role.sql` now creates ONLY an inactive NOLOGIN role.
   Fixed pg_catalog/pg_temp search path, qualified catalogs, PostgreSQL 18 and
   exact target/session guards precede creation. Empty-state checks cover all user
   relation kinds (including sequences), types, routines, operators, extensions,
   event triggers, foreign servers, large objects, publications and subscriptions.
   Unexpected schemas are rejected without the `pg_%` wildcard bug.
3. Existing roles are accepted only after complete restricted attribute checks,
   no outgoing memberships/settings and no ownership/ACL/policy dependencies across
   the branch. Only the creating operator's ADMIN-only incoming membership is
   allowed (no INHERIT or SET option). This is strict semantic repeatability, not
   provenance authentication: the operator must explicitly approve matching existing
   state from preflight. NOLOGIN remains mandatory; stored password presence cannot
   be inferred from pg_roles and is not a safety credential while login is disabled.
   No password repair or activation is performed. After hardening, this first-stage
   file deliberately fails its dependency check; use a separately reviewed resume
   procedure rather than bypassing it.
4. Re-run the independent read-only inventory after creation. Expect exactly the
   inactive restricted role plus PostgreSQL's creator administrative membership;
   unchanged database/schema/default ACLs, no ownership or added application objects.
   PUBLIC privileges still apply to this NOLOGIN placeholder: it is not yet a usable
   restricted application identity and must not be granted to another role.
5. `security/runtime-role-hardening.sql` is a SEPARATELY APPROVED second operation,
   not part of initial role creation. It keeps NOLOGIN, revalidates target/role/empty
   state, revokes PUBLIC CREATE/TEMP and schema CREATE, and grants runtime only
   CONNECT/USAGE. For the sole reviewed actual creator neondb_owner, it revokes both
   global AND public-schema default grants from PUBLIC/runtime. PostgreSQL 18 types,
   schemas and large-object defaults are included; schemas/large objects have only
   global defaults. It rejects other creators/schemas, residual default grants,
   unexpected dependencies and effective CREATE/TEMP failures transactionally.
   This fixes E01; REVOKE warnings are not treated as evidence of success.
6. Any additional creator, existing schema/object, database consumer or grant chain
   requires a new privilege review. No blanket automatic future DML/EXECUTE/sequence
   grants. Built-in pg_catalog functions/types retain PostgreSQL defaults; user
   routines and helper roles need separate explicit grants and security review.
7. Only after separate credential/LOGIN approval and live least-privilege checks may
   runtime credentials be privately provisioned. Future business access additionally
   requires approved Auth/identity bridge/RLS and negative integration tests. SQL
   role creation must use a reviewed SQL connection, not Neon role-creation APIs
   that grant neon_superuser. Nothing here authorizes executing any file.

### Runtime evidence, pooling and migration separation

`assertRestrictedRole` now validates exactly one complete row with literal false
capability fields and exact CURRENT_USER AND SESSION_USER unitrally_runtime.
Empty, duplicate, partial, extra-field, null, truthy/string and elevated evidence
denies. Catalog checks include NOINHERIT, all outgoing memberships, ownership via
pg_shdepend across object classes/databases, role-specific settings and effective
PUBLIC CREATE/TEMP/schema CREATE. Missing evidence or query errors fail closed.

The infrastructure factory no longer exports raw Drizzle/pool/client or arbitrary
query callbacks. Its only operation is a fixed read-only verification transaction:
check transport, BEGIN READ ONLY, fixed local search path, role check, SELECT 1,
COMMIT. EVERY checkout, including reuse, repeats role verification. Failure attempts
ROLLBACK and always destroys the client, including rollback/commit uncertainty.
No business query surface is enabled until a reviewed authenticated gateway exists.
This deliberately defers the Drizzle business handle, without changing the approved
Drizzle architecture or adding an authorization implementation.

The pinned pg hook captures the mechanism actually selected for SASL transmission,
not just the offered list. Missing selection or non-PLUS selection denies required
channel binding; TLS certificate and hostname verification remain strict. An offline
real-pg-client authentication-path contract test protects the internal hook on
upgrades; it is not proof of a live TLS/server authentication exchange.

DATABASE_URL must still name unitrally_runtime on the pooled host; there is no
DATABASE_URL_DIRECT fallback. Direct/admin credentials remain operator-only.
Drizzle config remains offline and credential-free, journal entries remain empty,
and no apply command is added. Separate direct migration execution remains a later
reviewed operator workflow, never routed through the ordinary runtime pool.
Trusted administrator changes can race checks; these guards do not claim security
against a compromised owner or replace RLS. Incoming grants to runtime and session
termination/rotation still require operator monitoring and review.

### Narrow recovery and readiness

Before COMMIT: ROLLBACK on ANY error, unexpected row or postcondition. If commit
outcome is uncertain, stop and reconcile with the independent read-only inventory.
After successful first creation, leave the role NOLOGIN while investigating.
Removal requires explicit recovery approval and exact target/operator/no-dependency
verification; use only a reviewed single-role DROP without CASCADE if it is proven
newly created by this operation and unused. Never DROP OWNED, reset or remove data.
Hardening rollback is a separate approval using exact captured ACL/default-ACL
inverse changes, never blanket PUBLIC grants. No automatic rollback writes exist.

**Readiness: ready for final review and explicit approval of the first NOLOGIN
creation only, conditional on fresh preflight matching the exact expected state.**
Not an execution approval or live PostgreSQL compatibility certification. Native
SQL execution, Neon catalog visibility/operator privileges, existing defaults,
repeatability/rollback, pooled TLS/SCRAM and eventual Auth/RLS concurrency remain
unverified offline. No database connection was opened by P1-T02F. Independent
PostgreSQL 18 execution tests require a separately authorized disposable target.

References: [PostgreSQL 18 default ACL semantics](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html),
[cross-object shared ownership dependencies](https://www.postgresql.org/docs/18/catalog-pg-shdepend.html),
[Neon SQL-created role privileges](https://neon.com/docs/manage/roles).

## P1-T02H — application privilege boundary and Neon-managed defaults (2026-10-28)

**Review preparation only; hardening NOT EXECUTED or approved.** This section
supersedes the P1-T02F/G blanket rejection of all other default-ACL creators. The
first NOLOGIN role creation was separately authorized and committed, as recorded
in DEVELOPMENT_TRACKER.md. Its original SQL/hash is preserved unchanged.

### Read-only findings and root cause

Fresh direct queries confirmed damp-sun-42828904 / br-solitary-dawn-b400xlnv /
neondb, PostgreSQL 18.6, operator neondb_owner. unitrally_runtime remains NOLOGIN,
NOINHERIT, NOBYPASSRLS, non-owner, without outgoing memberships or explicit object
grants. Only incoming membership is the expected owner ADMIN=true/SET=false/
INHERIT=false grant. No application tables/routines, role settings or RLS fixtures
exist. Search path initially "$user", public; review probes use pg_catalog, pg_temp.

The old guard incorrectly assumed neondb_owner was the only default-ACL creator.
Actual provider defaults are TWO public-schema entries created/granted by
cloud_admin to neon_superuser WITH GRANT OPTION: table DELETE/INSERT/MAINTAIN/
SELECT/TRUNCATE/UPDATE and sequence SELECT/UPDATE/USAGE. These affect future objects
created by cloud_admin, not by neondb_owner. They do not grant runtime access:
runtime has no memberships. cloud_admin is a superuser; provider/operator roles
neon_superuser/neon_service/neondb_owner are privileged and remain trusted
administrators, not application identities. We do not try to deny them using RLS.

PUBLIC currently confers CONNECT/TEMP on neondb and USAGE on public. Runtime thus
has TEMP despite NOINHERIT; it has neither database CREATE nor schema CREATE.
Missing neondb_owner pg_default_acl entries do NOT mean default deny: PostgreSQL
implicitly grants PUBLIC EXECUTE on new functions and USAGE on new types. Revised
read-only default-resolution query confirmed both implicit grants. These application
defaults, not provider-owned defaults, are the intended hardening targets.

### Revised candidate and exact proposed effects

`security/runtime-role-hardening.sql` remains a separately approved, guarded,
transactional operation on the still-empty application database. It neither creates
nor alters a role, password, table, schema, policy or helper function. It:

1. Rechecks exact target/operator/PostgreSQL 18, empty-object state and restricted
   NOLOGIN role flags, memberships, settings and ownership/dependencies.
2. Allows ONLY the exact nine flattened provider grant entries observed above,
   including creator, schema, type, grantee, grantor and grant option, in exactly two
   default-ACL records. Any provider drift/new creator stops for review. Capture the
   full provider rows and provider/operator effective privileges; require equality
   after the proposed operations. Do not simply whitelist arbitrary cloud_admin ACLs.
3. Proposes `REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC`. This affects every
   PUBLIC-only consumer of THIS application database. PostgreSQL has no role-specific
   DENY that could override PUBLIC. Preserve provider explicit database grants; all
   four inspected provider/operator identities currently retain effective TEMP
   independently (cloud_admin is superuser; others have inherited/explicit grants).
   Postconditions require their CONNECT/CREATE/TEMP/schema privileges unchanged.
   New consumers require a fresh review. No other database/system-schema ACL changes.
4. Proposes REVOKE ALL on neondb/public from runtime, followed by only CONNECT on
   neondb and USAGE on public, without grant option. No DML, sequence, routine or
   sensitive-data grant. PUBLIC schema CREATE is already absent; unexpected effective
   runtime CREATE aborts rather than broadening the cleanup scope. PUBLIC schema
   USAGE and system catalog defaults remain untouched.
5. Proposes ALTER DEFAULT PRIVILEGES **FOR ROLE neondb_owner only**: REVOKE ALL FROM
   PUBLIC/runtime globally on TABLES, SEQUENCES, FUNCTIONS, TYPES, SCHEMAS and LARGE
   OBJECTS; additionally IN SCHEMA public on TABLES, SEQUENCES, FUNCTIONS and TYPES.
   Per-schema defaults add to globals, so both layers must be checked. These are
   future defaults for the actual application creator in this database, not changes
   to cloud_admin/neon_superuser or all existing provider objects. No future automatic
   data/EXECUTE grants are added. Reject unreviewed app schemas/grantees.
6. Asserts no residual explicit PUBLIC/runtime application default grants, exact
   provider-default preservation, unchanged provider/operator effective privileges,
   runtime CREATE/TEMP denial with CONNECT/USAGE only and continued NOLOGIN/NOBYPASSRLS.

This separates provider from application authority by actual creator, not merely
object schema or grantee. Additional migration creators need a new default-privilege
plan before use. Do not create UnitRally objects as cloud_admin/neon_superuser.
Default privileges do not retroactively revoke existing object ACLs; the empty-state
guard is mandatory. Conditional repeats are allowed only with the same provider
baseline and empty schema. Existing scope must be reviewed again after migrations.

### Verification, negative tests and RLS prerequisites

`runtime-role-verification.sql` resolves provider grant names and application
defaults (including implicit acldefault when no global entry exists), distinguishes
global/public-schema scope and prints setting names rather than arbitrary private
values. Both default layers must yield ZERO PUBLIC/runtime entries after approved
hardening. Capture and compare provider/default/ownership/membership inventories
before and independently after execution; approved differences are limited to the
specified application database/runtime/default ACL entries.

`runtime-role-negative-tests.sql` is read-only capability evidence. Current live
result: all denial booleans true EXCEPT temp_denied=false, as expected before
hardening. Application fixture count is zero, so object-denial evidence is vacuous
and row isolation is NOT tested. The revised provider-baseline SELECT matches all
nine managed grants; verification artifacts execute read-only successfully.

`runtime-role-negative-test-plan.md` prepares H01–H18, including real forbidden DML,
column grants, functions, SET ROLE, system/RLS changes, raw GUC spoofing, cross-tenant
access, revoked sessions and transaction/pool reuse. These tests are NOT RUN on this
empty database and require separate synthetic fixture/schema and credential approval.
Do not SET ROLE from a BYPASSRLS owner and call that a real runtime-session test.

Before application access: reviewed signed-identity bridge, live session/membership/
scoped checks, ENABLE and FORCE RLS on tenant tables, USING/WITH CHECK policies,
composite tenant constraints, narrow explicit grants and atomic audit. Never grant
runtime ownership, memberships, TRUNCATE, REFERENCES, role administration or helper
replacement rights. TRUNCATE/REFERENCES are outside row policy filtering. Every
SECURITY DEFINER helper/view is separately reviewed for privilege escalation and
fixed trusted search path; unsigned GUCs never establish identity. A valid login
does not replace current authorization. Provider/owner compromise remains a trust
limit even with FORCE RLS.

### Separate execution prerequisites and recovery

Obtain founder approval for the revised hardening file/hash and the PUBLIC TEMP
impact, not reuse first-role approval. Verify consumer inventory and exact provider
baseline immediately before any approved transaction. Preserve NOLOGIN and current
private credentials. Use an exclusive operator change window; stop on any drift or
denied query. ROLLBACK on errors/postcondition failure; unknown commit outcome means
fresh read-only reconciliation, never automatic retry. Recovery requires reviewed
inverse ACL/default-ACL SQL from exact pre-state with separate approval; do not
remove provider grants or restore blanket PUBLIC privileges as an automatic fix.
No login activation, authentication, RLS schema or migrations are included.

**Readiness: prepared for separate hardening approval**, conditional on exact live
preflight/hash and acceptance of the database-local PUBLIC TEMP impact. Native
execution/idempotence/rollback of this proposed write remains untested. No privileges
were changed under P1-T02H; runtime remains inactive and application data access
disabled. No claim of a completed RLS security boundary is made.

Primary references: [Neon role model](https://neon.com/docs/manage/roles),
[PostgreSQL 18 default privileges](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html),
[privilege semantics](https://www.postgresql.org/docs/18/ddl-priv.html),
[RLS limits](https://www.postgresql.org/docs/18/ddl-rowsecurity.html).

## P1-T02I — separate application-only and PUBLIC TEMP approvals (2026-10-28)

This supersedes the combined P1-T02H execution proposal, not its provider-preservation
requirements. See security/privilege-hardening-approval-package.md for exact order,
effects, verification and failure/recovery conditions. Neither package is executed.

- Package A: runtime-role-hardening.sql now preserves existing database PUBLIC ACLs
  and runtime TEMP, hardening only explicit runtime CONNECT/USAGE and neondb_owner
  global/public-schema object defaults. Safe incremental preparation while NOLOGIN
  and business access remain disabled. It does NOT complete runtime least privilege.
- Package B: database-public-temp-hardening.sql is a separate guarded transaction
  whose sole persistent operation is PUBLIC TEMP revocation on neondb. It requires
  verified Package A state and separate consumer-impact approval. Do not chain it
  automatically with A or reuse the obsolete combined candidate hash.
- Fresh read-only evidence: same target/version/role/ownership/provider two-record,
  nine-grant default baseline. Runtime still has PUBLIC TEMP, no outgoing memberships
  or ownership, and no application objects/fixtures exist.
- Known login identities cloud_admin/neon_service/neondb_owner have independent TEMP;
  neon_superuser has independent TEMP as a NOLOGIN role. Runtime, token_roles and
  sixteen pg_* NOLOGIN role identities are PUBLIC-dependent. Purpose/actual usage of
  token_roles is not confirmed; role rights do not prove a service dependency.
  Observed cloud_admin client/pg_cron sessions were in postgres, not neondb. Catalog
  snapshots cannot exclude dormant jobs/external scripts/future users. Resolve B's
  consumer impact separately; it does not block approval of A, which preserves TEMP.
- Runtime adapter's TEMP rejection remains unchanged. Keep runtime inactive after A;
  resolve B before activation, alongside reviewed Auth/identity/RLS/audit integration.
  Neither approval permits schema execution. Both candidates still require an empty
  database, so schema delivery first requires revised review rather than bypass.

Negative capability checks can run read-only now; after A temp_denied remains false,
after B it must be true. Actual tenant-data/RLS/forbidden-write tests remain deferred
to separately approved isolated fixtures and genuine restricted sessions. No new
policy approval, database write, credential activation or schema change is implied.

## P1-T03B — offline Auth/schema preparation (2026-10-28)

Founder approved self-managed Better Auth, invitation-only, with public/implicit
signup disabled (DL-P1-020). Login/email/session/recovery settings and DL-P1-022
identity/key management remain pending. Package A is already applied; do not repeat
it. Package B remains unexecuted/unapproved and runtime remains inactive.

See security/phase1-auth-schema-preparation.md for 22-table Drizzle model, two
offline candidate migrations, full invitation protocol, transaction identity/RLS
contract, tests and remaining migration approval gates. No Neon connection or
schema application occurred. Embedded PGlite tests are disposable/in-memory only;
they are not proof of Neon Auth/session/tenant-policy correctness.

The new typed package-a-verification.ts compares only the expected migration-owner
default-ACL ownership delta and actual schema-owner grantor; substantive role,
ownership, provider/PUBLIC ACL, grant-option and TEMP checks remain strict. Its
regression tests replace one-off checker assumptions, not the approved Package A
SQL. Revised read-only verification SQL exposes these actual PostgreSQL semantics.

Do not use the new migration journal entries as evidence of applied schema. No
permissive policies, Auth/runtime credentials or application write path exist.

## Milestone 1/2 current state — 2026-10-28

Milestone 1 subsequently applied the exact approved 0000/0001 package; the tracker
records successful independent Neon verification. Historical unapplied statements
above describe their original tasks. Do not rerun those migrations.

Milestone 2 implements local Better Auth/session/permission/invitation infrastructure
and an offline signed-context RLS candidate. See
[milestone2-implementation.md](security/milestone2-implementation.md) for precise
implemented/offline/live boundaries and required approvals. /login and /secure
are available locally; real login and company data access remain disabled in code.
No Neon connection/write or activation occurred in Milestone 2. The candidate
security SQL is outside the executed migration journal and has an execution
interlock. Never use the Phase 1 runner or manual SQL execution to apply it.

Runtime still requires separate TEMP resolution, Auth connection/credential and
identity/key-management review. Commented environment examples grant no authority;
do not put neondb_owner into DATABASE_URL or DATABASE_URL_AUTH. No extra credential
is needed for the disconnected dashboard or synthetic Building Management demo.

## Milestone 2B — current activation preparation

See [milestone2b-activation-package.md](security/milestone2b-activation-package.md)
for implemented invitation-only email/password/reset, verified enrollment,
database-backed atomic invitation acceptance, explicit pending role proposals,
key rotation/custody and exact SQL package boundaries. The manifest and offline
checker bind all proposed hashes without loading credentials or opening sockets.
Existing applied migrations are unchanged. Every new remote write remains unapproved.

The candidate now separates NOLOGIN security preparation, invitation functions,
PUBLIC TEMP impact and future LOGIN flags. No package is automatically chained.
Actual provisioning adapter/operator/recipe, ownership-challenge persistence/email
adapter, cryptographic review, forward Drizzle tracking alignment/guarded executor
and real Neon pooled/concurrent-session evidence remain activation gates. No named
operator, role template, staff ceiling, key or credential is inferred from fixtures.

## Phase 1 / Milestone A continuation

See [milestone-a-activation-package.md](security/milestone-a-activation-package.md)
for concrete ownership/provisioning persistence, scoped invitation/grant/membership
revocation, restricted runtime composition, setup variables, current policy gates
and consolidated SQL transaction/tracking/recovery. This supersedes the implementation
gaps above; it does not approve pending business policy or activate any live service.

Fresh SELECT-only Neon verification confirmed the exact approved project/branch/neondb,
PostgreSQL 18.6, 22 FORCE-RLS foundation tables, zero policies/users/companies and
restricted NOLOGIN runtime. The four provider/default ACL records remain unchanged;
pgcrypto 1.4 is available but uninstalled. Security helpers have NOT been installed.
No grants, schema writes, Package B or login activation were performed.

`scripts/security-readonly.ts` enforces read-only mode, TLS and exact target/operator
before catalog reads. It prints only non-secret metadata. Its captured pre-activation
ACL/schema/default/membership fingerprint is
`ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`.
Any changed baseline stops activation; do not replace the expected fingerprint simply
to make a check pass. Refresh this evidence again immediately before approved writes.

Applied 0000/0001 migrations/journal remain unchanged. The proposed custom package
uses `drizzle.security_activation_batches`, separate from the original foundation
journal. Do not run automatic schema push/generation/apply or duplicate interval
ALTERs; reconcile the forward Drizzle model/snapshot head before Milestone B schema
generation. CLI compilation and injected offline execution tests confer no Neon write
authorization. PUBLIC TEMP/key/password/LOGIN operations remain separately gated.

## Milestone D — current consolidated activation entry point

Use [Phase 1 live activation plan](security/phase1-live-activation-plan.md) for the
single A/B/C sequence, exact hashes, assembly tracking, prerequisites and acceptance.
`npm run activation:check` is offline only and cannot execute SQL or load credentials.
It retains all six candidate gates, one BEGIN and no final COMMIT. The historical
A executor cannot execute the combined package with its old inventory assertions.
No SQL candidate or applied foundation hash changed in Milestone D.

Fresh SELECT-only Milestone D probe reconfirmed the approved target, PostgreSQL 18.6,
22 forced-RLS tables, no policies/users/companies, restricted NOLOGIN runtime and
the unchanged `ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`
baseline fingerprint. This does not verify uninstalled helpers or live workflows.
PUBLIC TEMP still blocks the current runtime/Auth validators; no exception or
provider-role modification was introduced. All activation interlocks remain closed.

## Milestone E — executable preparation, not execution

The same [single activation plan](security/phase1-live-activation-plan.md) now includes
the guarded operator CLI and forward restricted worker candidate. A/B/C SQL and the
original two foundation hashes are unchanged. E adds only an unexecuted NOLOGIN mail
role, three restricted RPCs and lease/status columns on the encrypted outbox. It does
not add business tables, users, approved recipes, keys or credential activation.

Run `npm run db:reconcile` to check the separate activation-aware Drizzle snapshot.
The two invitation interval columns/check are owned by the existing A SQL candidate;
they must not be applied again. `npm run db:generate` diffs from the reconciled head
into non-overwriting forward candidates, not the original foundation journal. Custom
security objects remain SQL-manifest-owned. Snapshot existence is not live evidence.

Only the operator's offline --check and SELECT-only --reconcile modes have run.
Fresh reconciliation returned FOUNDATION_BASELINE after validating identity, exact
table inventory, zero records/policies, original journal and restricted role baseline.
The baseline fingerprint remains unchanged. --execute is a future separately approved
operation guarded by exact SQL, bundle, execution-source and approval-record hashes.
Do not infer authorization from executable code or populate the example approval.

PUBLIC TEMP continues to block restricted live login. No Package B or provider role
change occurred. Native multi-session tests require separately prepared loopback-only
PostgreSQL 18/unitrally_native_test with explicit disposable confirmation; no native
runtime/target was available here, and no Neon write was substituted for that test.

## F2 v2 retained-TEMP development exception — PROPOSED (2026-10-31)

The new versioned F2 candidate leaves database PUBLIC TEMP and token_roles unchanged.
Historical no-TEMP statements above describe earlier candidates, not v2 approval.
Ordinary strict role validators are unchanged. Only the private manifest-bound,
unexpired v2 development receipt allows effective TEMP on the three existing
restricted service identities; every other capability denial remains mandatory.
The exact candidate, residual resource/DoS risk, approval fields, atomic execution,
independent reconciliation and incident recovery are in the existing consolidated
`security/phase1-live-activation-plan.md`, section “F2 v2”. No new migration, provider
permission change, live credential, key or data operation was performed here.
