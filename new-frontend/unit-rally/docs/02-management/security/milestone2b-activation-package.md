# Milestone 2B — authentication/security activation review package

**Current continuation:** [Milestone A](milestone-a-activation-package.md) records
implemented persistence, provisioning, revocation and fresh read-only Neon evidence.
Its revised hashes replace earlier candidates for review; no execution is approved.

**Status: PROPOSED — NOT APPROVED FOR REMOTE EXECUTION OR LIVE ACTIVATION.**
Latest founder task selects invitation-only email/password for implementation and
permits conservative technical defaults. It does not approve pending staff policies,
remote grants/migrations, keys, login credentials, email delivery or live accounts.
This document supersedes Milestone 2's disabled-method/inert-enrollment descriptions
only where implementation below now exists. runtime.ts still returns null.

## Implemented local components

- Better Auth 1.7.14/Drizzle factory now supports email/password with mandatory email
  verification, disabled public signup/implicit creation/social methods/linking and
  fresh session reads. Passwords use the pinned SDK's scrypt implementation.
- User/credential creation hooks require process-private AsyncLocalStorage enrollment
  authority. Only a locked, unconsumed email-ownership challenge bound to a recorded
  invitation can mint the WeakSet-backed proof. Forged JSON cannot mint it. A forwarded
  invitation alone is insufficient. Verification consumes its challenge once; invite
  consumption remains a separate authenticated company transaction.
- enrollInvitedIdentity consumes the proof and runs SDK user+credential creation in
  the SDK adapter transaction. It never overwrites an existing recipient/password.
  Existing recipients must sign in/reset. Failed creation rolls back user/account;
  a new ownership challenge is required for another attempt. The advanced exported
  @better-auth/core/context transaction seam is pinned/tested and needs upgrade review.
- Session creation is limited to the SDK's email-sign-in flow. User changes and account
  linking remain denied; only the SDK's validated reset-password flow may update the
  credential hash. Reset expiry/replay checks are SDK-owned; password change and session
  deletion use adapter transactions. No secondary session cache is configured.
- Password-reset requests have generic unknown-account responses, trusted-origin
  links, no automatic sign-in, no public user creation and no credential/URL logging.
  Reset form removes the token from browser history after receiving it, stores no
  browser credentials and uses no-referrer metadata. An unverified account never
  receives a reset email or becomes verified through reset. Verification of new
  recipients uses the separate invitation ownership proof, not generic signup.
- Login/reset UI is implemented but only renders working forms after runtime
  activation. Today /login and /reset-password truthfully show activation states;
  /secure denies unauthenticated access. Existing dashboard/building demos stay public,
  disconnected and synthetic. No real password/email is accepted in the inactive UI.
- Server permission guards require fresh repository snapshots. DB RPC acceptance has
  its own signed-context, current-session, tenant, stored-inviter and delegation checks.
  No server navigation check substitutes for RLS.
- Email transport is dependency-injected. Tests use an in-memory sink only. No SMTP/API
  client, sender/provider, credential, queue or actual message delivery is enabled.

The concrete HTTP allowlist prepares get-session, sign-out, email sign-in,
request-password-reset and reset-password. All public signup/social/account-linking
paths still deny. Allowed paths return 503 while getAuth() is null. No generic
registration endpoint or invitation handler has been mounted.

## Conservative technical defaults and pending role policies

Technical defaults in security-defaults.ts: 8-hour sessions, refresh age 30 minutes,
15-minute reset/ownership verification, 15–128 character passwords, 24-hour invitation
acceptance proposal and 30-second DB contexts. Secure/HttpOnly/SameSite=Lax cookies,
HTTPS single trusted origin, no cookie cache and no automatic signup session apply.
SDK rate limits include 10 requests/minute generally, 5/minute sign-in/reset and
3/minute reset-request. Development limiter is process-local; multi-instance or
serverless activation needs durable limiting/trusted-proxy configuration review.

ASCII email addresses use trim + lowercase, matching the pinned SDK. No provider
dot/plus rewriting. Unsupported internationalized addresses reject in this candidate;
expanding support requires tested SDK/invitation/SQL parity, not silent case assumptions.

Every role below is **PROPOSED — NOT APPROVED**, code fixtures only, not seed data:

| Role | Scope | Exact proposed permissions |
|---|---|---|
| Minimal Company Administrator | Company | company.members.read, company.members.invite, company.members.manage, company.roles.manage, property.access.manage |
| Building Setup Operator | Company | property.read/create/update/archive/restore, unit.read/create/update/archive/restore, dashboard.executive.read |
| Property Manager | One property | property.read/update, unit.read/create/update, dashboard.property.read |
| Property Reader | One property | property.read, unit.read, dashboard.property.read |

Company administration confers no automatic operational/audit permission in these
proposals. Executive widgets still need their underlying reads. No audit.read grant
is proposed while audience policy is pending. No later-phase staff/finance roles.
Proposed manager ceiling permits ONLY the Property Reader role/three permissions,
within one explicitly delegated property, intersected with the manager's current
permissions. property.access.delegate plus a live ceiling record must be explicitly
issued; neither is a default. No self, company-wide, admin or redelegation grant.
Actual role IDs, staff ceilings, access duration and multi-company eligibility need
owner confirmation. The candidate blocks an additional company membership if any
other-company membership history exists until that eligibility policy is reviewed.

## Exact database package and execution separation

milestone2b-package.json binds the target and SHA-256 of these five files. LF rules
in .gitattributes preserve them across Windows/Unix. The two already applied
foundation migration hashes remain unchanged. No third journal entry is fabricated.

| Order/package | File | Proposed effect |
|---|---|---|
| A, separate transaction | milestone2-security-candidate.sql | NOLOGIN Auth/verifier roles; private security/crypto schemas; pgcrypto 1.4; empty protected keys; verified_context/authorize; scoped hierarchy SELECT policies; private four-table Auth adapter access |
| B, separate transaction after A | milestone2b-invitation-candidate.sql | Explicit stored grant-interval columns/check; NOLOGIN access-function owner; lock/session/email helpers; narrow atomic invitation acceptance, grants and audit; no raw runtime DML |
| C, independently approved PUBLIC TEMP change | milestone2b-temp-candidate.sql | Sole permanent operation REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC; provider explicit TEMP preserved |
| D, separate later login approval | milestone2b-login-candidate.sql | Only enable LOGIN on the two restricted connection roles after TEMP/key/helper/role prerequisites; no passwords/users/seeds |
| Read-only evidence | milestone2b-verification.sql | Identity, operator, role/member/ACL/RLS/extension/default/TEMP/journal metadata; no key/token/password values |

Target: damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb, operator
neondb_owner, never the runtime. A has exact target/operator, advisory operator lock,
role, table/forced-RLS, zero-policy, original journal, schema/database ACL, provider
default and extension guards. Every write file has a distinct/default-deny approval
interlock inside its transaction. A/B deliberately prepare NOLOGIN roles, not enabled
accounts. C/D need separate approval; neither may be chained automatically.

The offline tool verifies file hashes/target and immutable foundation hashes:

```powershell
npx --no-install tsx scripts/check-security-activation.ts --check
npx --no-install tsx scripts/check-security-activation.ts --plan
```

It NEVER loads environment configuration, connects or executes; --execute rejects.
An approval GUC/file is only an operator interlock, never evidence replacing human
approval. The package is a review artifact, not an authorized/manual migration path.
A new guarded executor and migration-tracking integration must still be reviewed
before remote execution. Do not reuse the historical foundation runner.

B's grant_valid_from/grant_valid_to are mandatory stored intent, not recipient input.
No access expiry or indefinite duration is inferred at acceptance. Existing intents
cause a stop rather than a backfill. These pending SQL additions are intentionally
not folded into the applied 0000/0001 Drizzle snapshots; current schema.ts still
describes that baseline. A forward Drizzle migration/model/journal alignment is
required before invitation-authoring integration/remote execution. No auto-push.

## Trusted identity, ownership and exact invitation transaction

The signed JSON-byte contract remains versioned HMAC-SHA256 with actor/session,
company/action/database, PID/full xid, issued/expiry and nonce. Internal purposes
invitation.accept/company.provision do not grant catalog permissions. The SQL
verifier authenticates MAC/expiry/transaction binding and directly reads current
session/user state. Missing/error/ambiguous evidence denies. Runtime/Auth SQL cannot
read context keys or directly execute private verification/metadata/locking helpers.

Verifier owner is NOLOGIN/NOBYPASSRLS. Auth identity evidence is column-restricted:
session id/user_id/expires_at and user id/email/name/email_verified, never session
bearer tokens or credential hashes. A separately owned narrow access function may
mutate only its required tables, with explicit role policies under FORCE RLS.
Runtime never gets INSERT/UPDATE/DELETE on memberships, grants, invitations or audit.
Auth role cannot access company data or signing keys. Migration credentials are
rejected by ordinary runtime/Auth connection configuration and privilege checks.

acceptInvitedMembership uses one verified restricted checkout:

1. BEGIN READ COMMITTED; fixed pg_catalog/pg_temp path, bounded lock/statement timeouts;
   validate transport/role for every checkout; obtain backend PID/full xid.
2. Sign fresh verified principal with invitation.accept; parameterized transaction-local
   set_config carries the envelope/MAC. Only a fixed parameterized RPC is called.
3. RPC verifies context and capability digest, then takes the company advisory lock
   hashtextextended(company UUID,72461). Reverify and SHARE-lock active signing key,
   Auth session/user; SDK session DELETE/reset must wait for a prior accepted writer.
4. Lock invitation FOR UPDATE; recheck unconsumed/unrevoked/unsuperseded/expiry,
   CURRENT verified recipient email and active company. Locking is followed by fresh
   volatile SQL checks, not reuse of stale server permission claims.
5. Re-resolve stored inviter and current membership/profile/role/permissions. Company
   invitations require company.members.invite plus company-role/property-access
   management as appropriate. Managers require the exact live property delegation,
   allowed role, every target permission inside ceiling and their own current grants.
   Broadened/archived roles, unknown catalog keys and pending audit grants deny.
6. Resolve/create only the recipient's minimal profile/membership. Reject suspended/
   revoked/expired membership, self grants and unapproved multi-company eligibility.
   Insert exactly stored scoped role intervals. Native exclusion constraints reject
   duplicates/overlap; no silent merge, widening, retry or history deletion.
7. Consume invitation and insert immutable actor audit in the SAME transaction.
   Any audit/grant failure rolls back all membership/grant/consumption/profile writes.
   COMMIT once. Replays deny. Uncertain commits destroy the checkout and require
   read-only reconciliation by immutable invitation/actor/audit references, no retry.

All future company permission/delegation/lifecycle writers must use the same company
lock BEFORE their deterministic row locks. Direct runtime DML remains denied so it
cannot bypass that contract. Auth reset/logout uses row locks and deletion, not this
company lock; the acceptance helper's SHARE locks serialize session/key revocation.
Reads remain statement-snapshot consistent: later statements see committed revocation;
an already-running read may finish. Tests cover same-backend transaction reuse and
stale context after rollback/commit/session deletion; true independent pooled-session
concurrency is NOT proved by one embedded PGlite backend.

## Provisioning transaction and explicit remaining business gate

provisioning.ts implements a fail-closed transaction protocol, not a production DB
adapter. No Company Admin or manager capability is a provisioning-operator approval.
Before a real adapter/SQL function can activate onboarding, owner must identify the
operator/recovery authority and approve an immutable first-admin permission recipe.
No operator/recipe rows or administrator users are created by this package.

Exact required transaction order for that separately reviewed adapter:

1. Resolve fresh verified operator AND recipient sessions; bind operator purpose
   company.provision to the verified direct-target runtime transaction, never an
   owner credential used by an application route. Default deny absent an operator
   allowlist record and owner-approved recipe reference.
2. Acquire the target-company/company-request advisory lock, then lock operator
   approval, unique provisioning request/dedupe row and verified recipient identity
   in deterministic order. Recheck operator activity/recipe and immutable request
   operator_ref/recipient binding AFTER locks. Never trust request operator IDs.
3. Reject consumed/mismatched/suspended cases; a committed retry may only reconcile
   the same immutable request/recipient, never bootstrap another administrator.
4. Create company, profile mapping, first membership and ONLY the approved recipe's
   roles/grants; mark provisioning_request completed/company_id. No implicit
   operational, audit, delegation or support access.
5. Insert audit including provisioning_request/company/actor references atomically;
   tenant FK agreement remains enforced. COMMIT once or rollback everything. External
   Auth enrollment/email side effects stay durable/retryable separate phases, with
   no company authority before final consumption. Never log proof/reset/signing data.

The named operator/recipe and actual persistence adapter are still unresolved; this
document does not claim that bootstrap provisioning is ready or implemented in SQL.

## Key custody, rotation, TEMP and recovery

No real signing/Auth/email/database secrets were generated. Server secret manager
custody is recommended; .env.local remains ignored for disposable development only.
UNITRALLY_CONTEXT_KEY is exactly 32 random bytes encoded as 64 hex characters,
validated without echo. The active key ID is non-secret. No key in manifests, SQL,
logs, browser variables or audit metadata. Provider/query parameter logging must
be reviewed BEFORE any secure parameterized key INSERT is authorized.

Key staging is a separate reviewed administrator transaction: temporarily assume
the key-owning NOLOGIN role only to issue a narrow schema/INSERT privilege to the
verified migration operator; insert binary secret via parameters and reviewed validity/
max-lifetime metadata under encrypted transport; revoke temporary privileges/SET
authority before commit. Never grant key SELECT to runtime/Auth/access-function owner.
This is a procedure proposal; no key-provisioning executor is implemented or authorized.

Rotation: provision a new unique key ID/secret as future-valid in protected storage;
stage the same value securely in the signer; switch signer only after DB verification;
retain old key only for the reviewed overlap (at least allowed context lifetime and
deployment drain); then expire it. Old key rejection is checked live, not cached.
An incident can revoke its validity immediately, fail closed and drain app pools;
never silently fall back to an old key or elevated credential. Do not print key rows.

The 32-byte SQL comparison uses a full fixed loop without early exit, but PL/pgSQL
is NOT a proven constant-time primitive. Independent crypto/timing review or a
vetted native replacement remains a HARD activation gate under DL-P1-022.

PUBLIC TEMP cannot be denied to just runtime while PUBLIC retains it. Package C
is a deliberate separate database-wide decision, not provider-default cleanup.
Known prior consumers: runtime/token_roles/pg_* NOLOGIN identities rely on PUBLIC;
cloud_admin/neon_service/neondb_owner/neon_superuser had independent TEMP. Current
consumer inventory, dormant jobs and Neon-managed purposes MUST be reconfirmed.
Unexpected logins/ACLs stop C. No Neon-managed role/default privilege is modified.
Both runtime and Auth verifiers still reject effective TEMP; activation cannot bypass it.

Each candidate transaction rolls back on precommit failure. A committed A followed
by B failure is staged NOLOGIN security, not completed activation: stop and reconcile
actual roles/functions/policies/columns read-only, never rerun blindly or drop/reset.
Uncertain commit: close connection, compare exact manifest/objects/ACLs/history using
a new read-only connection, then obtain a new reviewed recovery/forward plan.
D's NOLOGIN reversal blocks new logins but does not terminate existing connections;
close/drain application pools and review active sessions separately. No automatic
provider grants, PUBLIC restoration, journal repair or database reset is allowed.

## Required approval/verification before live use

- Independent security review of exact hashes, verifier/custody/rotation, helper
  ownership/defaults, RLS, real lock ordering and sensitive parameter logging.
- Fresh READ-ONLY Neon target/operator, empty-intent, role/ACL/default/pgcrypto 1.4
  capability and provider ownership verification; none was run in this milestone.
- Named provisioning/recovery operator, first-admin recipe, role proposals, actual
  staff ceilings/durations and multi-company eligibility decisions.
- Concrete ownership-challenge persistence/delivery adapter with expiry/replay/rate
  limits and durable external intent; no production ownership repository exists yet.
- Forward Drizzle model/journal/tracking alignment and a separately reviewed guarded
  executor with baseline/postcondition/uncertain-commit handling. Offline checker
  intentionally has no execution path.
- Separate approvals for A/B writes, C PUBLIC TEMP impact, secure key/password
  provisioning and D login flags. Configure sender/provider/origin/secrets out of Git;
  only then wire getAuth with restricted adapters. No current flag activates it.
- Live restricted Neon tests for login/reset/invitation, company/property denial,
  role/ceiling edits, immediate session/grant/key revocation, pooled reuse, independent
  concurrent accept/revoke/audit rollback and migration-admin fallback denial.

No new dependency or unrelated module was added. Tests are offline/synthetic; live
end-to-end authentication is not claimed. Final verification results are in the tracker.

Sources checked against pinned SDK and official [Better Auth options](https://better-auth.com/docs/reference/options),
[email/password](https://better-auth.com/docs/authentication/email-password) and
[database hooks](https://better-auth.com/docs/concepts/database).
