# P1-T03B — Better Auth and Phase 1 schema preparation

**P1-T03D update:** the five migration-candidate defects and operator procedure
below are superseded by [phase1-migration-approval-package.md](phase1-migration-approval-package.md).
Current hashes are in db/migrations/phase1-package.json. This historical preparation
record remains evidence; no migration, Auth activation or founder policy is approved
by the corrections. The identity/Auth/lifecycle activation gates remain unchanged.

Status: OFFLINE REVIEW CANDIDATE, not migration execution approval. Founder selected
self-managed Better Auth on 2026-10-28 (DL-P1-020). Package A is already applied and
must not be repeated. Package B remains unapproved. No database credentials, Auth
routes, session handling, email delivery or application DB writes are enabled here.

## Schema and migration boundary

`src/lib/db/schema.ts` defines 22 tables:

- Private unitrally_auth: user, session, account, verification, using Better Auth
  core field names mapped explicitly to snake-case columns and text SDK IDs.
- Public application identities/tenants: profiles (separate UUID + immutable
  issuer/Auth subject), companies, company_memberships.
- Hierarchy: properties, blocks, floors, units. Floor mandatory on units; block
  optional on floors. Building-wide active normalized unit uniqueness; separate
  active floor indexes for real blocks and the no-block group.
- Access: permissions, roles, role_permissions, membership_roles,
  delegation_authorities, delegation_allowed_roles, delegation_allowed_permissions.
- Durable intents/history: invitations, invitation_grants, provisioning_requests,
  audit_events. No resident, finance, maintenance or developer-sale tables.

Composite unique parent keys/FKs constrain company/building/block/floor/role/member/
invitation consistency. UUID application IDs, timestamptz instants, stable membership
identity, effective-dated grants, nullable archive metadata/version counters and
partial unique indexes preserve history. Roles/ceilings are EMPTY: the canonical
19-key catalog is code only, not operational role/grant seed data. No job title
confers permissions. Mandatory address/type/timezone defaults remain unspecified;
optional schema fields do not settle later form requirements.

Migrations are draft ordered files in db/migrations, generated without URLs:

1. 0000_p1_foundation_candidate.sql: schema/tables/checks/indexes/composite FKs and
   ENABLE RLS on every table, including private Auth tables.
2. 0001_p1_security_deny_candidate.sql: FORCE RLS; revoke PUBLIC/runtime table and
   private Auth-schema access; append-only audit triggers (UPDATE/DELETE/TRUNCATE).
   No permissive policies, signing helpers, keys, Auth-role grants or runtime DML.

The custom security migration is not represented by Drizzle table snapshots;
review it independently every time schema generation changes. Run this whole batch
in ONE separately reviewed transaction after guarded target/owner preflight. Never
expose an intermediate migration state or use push/automatic Auth migrations. No
apply script is provided; Drizzle config remains offline/credential-free.

The security candidate intentionally leaves even Auth access unusable under FORCE
RLS until separate least-privilege Auth-role policies/grants are reviewed. It is a
deny foundation, not a working authentication backend. Do not temporarily disable
RLS or reuse owner credentials to get Better Auth running.

## Better Auth integration design — not enabled

Use Node Next.js server-only integration, PostgreSQL Drizzle adapter with explicit
schema map `{ user: authUser, session: authSession, account: authAccount,
verification: authVerification }`. Keep SDK string IDs separate from application
UUIDs; profile issuer denotes this immutable Better Auth identity namespace, not a
browser-provided issuer. Prevent account linking or verified-email changes from
silently transferring application identity or invitation eligibility.

Core schema follows official Better Auth user/session/account/verification fields.
Better Auth and its Drizzle adapter are pinned to 1.7.14. Offline getAuthTables
metadata is checked against the explicit Drizzle map; no Auth/adapter instance is
initialized. Inert prepared-options.ts disables login methods, public signup,
implicit social creation (no providers), account linking and session-cookie caching.
Review SDK-generated schema changes on upgrades before approving DDL. No plugin
schema is assumed. Optional tokens,
password hashes, session bearer tokens and verification values remain private to
Auth infrastructure; session token storage follows the chosen SDK contract, not a
claim that the provider hashes every token. No application role can read these.

Three credential boundaries remain separate: direct migration owner; business
runtime; proposed restricted Auth adapter role. Future Auth role may mutate only
its four tables under reviewed Auth policies, not companies, memberships, grants,
audit or keys. Separate credential names/provisioning are pending, not added to
environment requirements now. Retain the existing runtime adapter's NO-BYPASS and
TEMP gates. No admin/direct fallback is accepted by either ordinary adapter.

Provider selection does not select password versus passwordless login, email
provider, origins, session lifetimes, rate limits or recovery authority. Propose
verified email-based login with explicit approved-origin configuration and HTTPS
Secure/HttpOnly cookies, reviewed SameSite/CSRF, session rotation and no cookie-based
session/permission cache. These parameters require review before enablement.

Set emailAndPassword.disableSignUp=true and requireEmailVerification=true if that
login method is chosen; all OAuth/public magic-link/phone/passkey registration or
account-linking paths are disabled unless separately reviewed. Social providers
remain unconfigured, with implicit creation disabled if any is later introduced.
Do not mount a permissive generic registration handler or admin create-user API.
User-create hooks must deny without trusted invitation/provisioning context; hooks
do not trust request fields. No public user creation through database REST access.

## Complete invitation-only protocol (implementation contract)

1. Verify the inviter's fresh server session and active company membership. For a
   Company Admin, require current company.members.invite plus relevant role/access
   management authority. For a manager require property.access.delegate AND active
   same-building delegation, explicit allowed-role/permission ceilings, current own
   permissions and no self/company/admin/delegation escalation. Missing ceilings deny.
2. Within one authorized transaction, lock stable authority rows in fixed order,
   resolve current target-role contents and active building, then record invitation,
   intended grant rows, dedupe key and immutable audit. No grant is active yet.
   Provisioning operator follows separate provisioning_requests flow, never a public
   invitation bypass. Named operator/recovery authority is still pending.
3. Generate cryptographically random invitation capability and store only a
   purpose-bound digest (never plaintext URL/token in audit). Expiry must be supplied
   from reviewed configuration; schema picks no default duration. Delivery is an
   external retryable side effect referencing the durable intent/dedupe ID, not an
   imaginary distributed DB/email transaction. Record delivery attempts separately
   in the future audited delivery service; never claim delivery from queued intent.
4. Opening the invitation link alone grants nothing. Existing recipient signs in and
   proves the CURRENT verified email matches the recorded recipient. For a new
   recipient, use a purpose-bound, expiring email ownership challenge sent to the
   recorded address, separate from possession of a potentially forwarded invite.
   Verification challenge creation/validation is private server-side; no public
   signup or generic account creation endpoint is exposed. Email canonicalization
   and provider behavior must be tested; never strip provider-specific dots/plus tags.
5. After verified recipient proof, an explicit server-only invitation provisioning
   operation may create/reuse the minimal Better Auth identity. This is authorized
   explicit creation, not implicit social/signup behavior. Creating an Auth account
   grants NO company access. Retry by immutable invite/identity references; a failed
   external Auth step leaves pending intent, not an activated membership.
6. Establish a fresh verified session for that exact subject. Recheck challenge,
   invite digest, purpose, expiry, revocation/supersession and recipient email under
   lock. Reject forwarded links/wrong subjects, stale email verification, expired or
   replayed challenges and existing suspended membership (Company Admin review).
7. Re-resolve the STORED inviter, not recipient authority. Lock current membership,
   role versions, grant/delegation/ceiling and invite rows. Recheck all step-1 checks
   and current role permissions: no stale authority, broadened role, self escalation
   or different-property grant. Trusted bootstrap uses its separately approved purpose.
8. In ONE transaction, atomically consume the invite, map/create internal UUID
   profile, establish only the minimal permitted company membership, create ONLY
   intended current authorized scoped grants and append audit. Auth-table operations
   are outside this application activation transaction unless a later reviewed
   narrow function explicitly unifies them. No success if audit or any grant fails.
9. Concurrent acceptances lock the invitation/CAS consumed_at and result in one
   activation/audit. A later replay denies or returns a safe idempotent receipt to
   the same authenticated actor, never adds grants again. Failed activation rolls
   back consumption, allowing authorized safe retry after complete revalidation.
10. Resend creates a new capability/intention and atomically supersedes/revokes the
    old one with audit. Failed delivery never revives the old token. Cancellation
    does not erase history. Pending invitation grants confer no access.
11. Each protected request revalidates live session, profile, company membership,
    scoped grants, role contents and delegation where relevant. Revocation updates
    stable authority/version rows and audit atomically; no JWT/cookie permissions
    survive committed revocation. Never reactivate revoked grants by restoring a parent.
12. Password/reset/email-change/recovery operations cannot bypass invitation rules
    or silently relink identity. Safe generic errors/rate limits prevent directory
    leakage. Secrets, full email challenges, cookies and signing contexts are not logged.

The pure permission-contract.ts is an OFFLINE specification oracle using trusted
synthetic evidence, not an HTTP authorization boundary or substitute for SQL checks.
No operational role/ceiling is selected by its positive tests.

## Transaction-safe identity/RLS contract — DL-P1-022 still PENDING

Auth/session boundary verifies opaque Better Auth session live (not cached cookie
claims), verified email and immutable profile mapping. Company/property identifiers
are untrusted selectors. Signing code derives actor/session from the verified
session, never request IDs; membership determines admissible company selection.

Check out one restricted pg client. BEGIN at reviewed READ COMMITTED semantics;
derive backend PID/full transaction ID, transaction nonce and fixed operation
purpose. Sign exact canonical versioned bytes containing actor/profile, non-bearer
session reference, company/property selection, database, PID, transaction ID,
audience/purpose, issue/expiry and key ID. Envelope lifetime/skew are pending setup,
not an approved number. Use parameterized transaction-local set_config only as a
carrier. Never session-level SET/global context, request-interpolated SQL or a token
that works across pooled transactions/backends. Drizzle queries use ONLY that same
transaction handle; do not use global db.query from inside the transaction.

Database verifier authenticates the envelope before policies resolve an actor;
checks purpose/size/format/algorithm/signature/expiry/replay binding, then live
session/subject, profile, membership/scoped grants, active ancestors and action.
No permission claims are authoritative. Missing verifier/context denies. Session
projection exposes only session ID/subject/expiry/revocation, never raw token; choose
and prove authoritative projection/revocation consistency, not an eventually stale
mirror. Auth session deletion/revocation and business checks need a common lock
order, reviewed helper privileges and negative concurrent tests.

Mutation and revocation acquire conflicting locks on stable authority rows (including
parent/version rows to cover grant insert/delete phantoms) in deterministic order.
Re-read authorization AFTER lock acquisition where READ COMMITTED snapshots require
a new statement. Later-ordered actions deny after committed revocation; earlier
authorized actions may finish before revoker commit. Prior reads cannot be recalled.
Mutation + immutable actor audit commit together. Rollback clears local context;
destroy failed/uncertain connections, never release a dirty client for another user.

HMAC/pgcrypto is a candidate, not approved code. Require proven safe constant-time
verification, canonical encoding, key custody, per-environment purpose separation,
rotation/overlap/rejection/incident plan. Keys are not in this schema or migrations.
Signer, verifier owner, policy-reader, audit-writer and Auth roles need separately
reviewed least privilege. No public minting/context-trust function or generic owner
gateway. SQL-only credentials cannot read keys or impersonate users. Compromise of
the trusted signer/owner/Auth authority remains an explicit trust limit.

SECURITY DEFINER, owner views, privileged role memberships, PUBLIC EXECUTE, TRUNCATE
and REFERENCES are bypass surfaces. Force RLS does not constrain BYPASSRLS/superuser.
Do not implement permissive placeholder policies or weaken verifier checks to make
authentication work. No identity verifier is implemented in this candidate.

## Corrected Package A verification semantics

package-a-verification.ts validates typed snapshots and actual ACL entries. Only
the two expected migration-owner pg_default_acl ownership records may be added;
other ownership/provider/PUBLIC/member/role drift still denies. Schema USAGE must
be granted by actual public owner pg_database_owner; database CONNECT by neondb_owner,
without grant option. It is a delta checker for the historical empty DB, not a new
preflight or permission to repeat Package A. Row-order/string-ACL assumptions are
removed; unknown grantors, extra ownership/grants and missing evidence still deny.
No checked-in old runner existed to repair; previous assertions were one-off scripts.

## Remaining DDL approval and later activation gates

The first deny-only DDL batch may be reviewed independently of unresolved signing
keys/login settings because it enables no application access. Exact SQL/target/
transaction approval, schema-contract review and normalization review precede DDL;
the identity, lifecycle, Auth-role and business-policy gates below precede their
affected activation, not permission to prepare or review unrelated foundation work.
Never describe deny-only table creation as completed P1 authentication/security.

- Explicit approval of exact migration batch/hash/verified target/operator and
  transaction/recovery runner; no authorization from Package A carries forward.
- Review pinned Better Auth/adapter 1.7.14 core-schema parity evidence and any later
  generated/plugin changes; login/email/origin/session/invite/recovery settings.
  Provider selection is the only newly approved policy item.
- Decide/prove DL-P1-022 verifier, key custody/rotation, authoritative session
  projection, lock semantics and minimal helper/Auth role/policy privileges.
- Resolve Package B before runtime activation; no login credentials now. If schema
  precedes B, revise B's empty-state guard under review, never bypass it.
- Prove normalization/collation parity on actual PostgreSQL 18 Neon before DDL
  approval. Candidate uses lower(normalize(btrim(value), NFC)); JS demo trim covers
  more Unicode whitespace. Embedded tests cover ASCII uniqueness, not universal
  locale/casefold equivalence. Preserve display identifiers and leading zeros.
- Implement/review archive/active-ancestor/reparenting guards, optimistic version
  checks, stable revocation locks, invitation acceptance transaction/functions and
  atomic domain audit before any CRUD access grant. These are not secretly supplied
  by FKs, partial indexes or append-only audit triggers. Access functions and derived
  property_access view remain deferred until verified identity/policies exist.
- Confirm actual role defaults/ceilings, multi-company staff policy, audit audience/
  retention and first-admin recovery before activating the corresponding flows.
- Re-run two-company real-runtime tenant/RLS/direct-call/concurrency tests after
  reviewed policy/functions. Embedded SET ROLE tests prove deny-only fixtures,
  not Neon authentication, sessions or completed company isolation.

## Sources and reproducibility

Official Better Auth [core schema](https://better-auth.com/docs/concepts/database),
[Drizzle adapter](https://better-auth.com/docs/adapters/drizzle),
[configuration](https://better-auth.com/docs/reference/options),
[session model](https://better-auth.com/docs/concepts/session-management).
Core fields/required nullability are checked against pinned SDK metadata offline;
this is not proof of live adapter permissions or working authentication.

Run npm run db:generate only for deliberate offline schema changes, npm run db:check
for journal consistency, npm run test:db-config for embedded migration/security tests,
and npm run check for static/build checks. PGlite is a pinned dev-only embedded
PostgreSQL dependency; tests instantiate it in memory with NO connection URL. Test
role/grant/fixture SQL executes only in those disposable processes. No Docker,
Supabase, hosted database or private environment is needed by these tests.
