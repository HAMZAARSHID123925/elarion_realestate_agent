# Phase 1 / Milestone A — authentication and security activation

Status: LOCAL IMPLEMENTATION; REMOTE ACTIVATION NOT APPROVED. This supersedes
implementation gaps in Milestone 2/2B, not founder decisions. No Milestone 2C guide
exists in this checkout. Pending operator/recovery, staff-role and DL-P1-022 decisions
remain pending. getAuth/getOnboardingRuntime still return null; no env flag enables them.

## Implemented and reused

Reuses pinned Better Auth/Drizzle 1.7.14, four private Auth models, login/logout/reset,
verified sessions, canonical permissions, signed DB context and existing demos. Public/
implicit signup and social/account linking remain disabled. No dependency was added.
Browser session status is projected to minimal self identity and expiry; bearer tokens,
network identifiers and extra adapter fields remain server-side.

- Request-scoped Auth composition keeps each SDK adapter on a fresh verified Auth
  client. Business RPCs use one pooled checkout, TLS/channel-binding, fresh role AND
  effective table-privilege evidence per transaction, local context and fixed SQL.
  Owner/direct credentials cannot substitute for runtime or Auth credentials.
- `/activate` and `/api/onboarding/{request,enroll,accept}` implement ownership,
  identity enrollment and company acceptance. Same-origin JSON, streamed body limit,
  strict schemas, durable limiter dependency, generic errors and no-store responses.
  URL fragments are immediately removed and never stored in browser storage. Company/
  type selectors are untrusted routing choices, not authority.
- Actual private SQL ownership challenges bind original capability, recorded recipient
  and a separate emailed challenge. Hash-only storage, expiry, replay/revocation checks,
  reissue invalidation and five/hour/capability issuance limit. Challenge consumption
  and SDK user/credential creation share ONE transaction. Existing accounts cannot
  have passwords replaced through enrollment. Raw Drizzle/pg timestamp evidence is
  parsed strictly; failure rolls challenge and identity writes back together.
- Concrete operator staging, first-company activation, exact-request idempotency,
  verified replacement-admin recovery, membership/grants and atomic audit SQL/services.
  No public company registration. Company Admin is not an operator.
- Invitation authoring/acceptance and membership/property-grant/invitation revocation
  recheck company/property scope, active roles, live ceilings and current authority.
  Managers cannot self-target, grant company authority, widen delegation or touch
  other properties. Grants keep explicitly stored effective intervals and history.
  Runtime receives no raw membership/grant/audit DML.
- `/api/access` and `/secure/access?companyId=...` expose only the fresh actor's
  current authorized company/scopes. Suspended, expired, revoked and cross-company
  access denies. Navigation reflects capabilities; it does not establish permission.
  Operational building integration remains Milestone B; existing demos stay separate.
- Archived roles now deny consistently in RLS, invitation authority and self-access.
  Property-scoped executive permissions and pending audit disclosure cannot escalate
  through server permission/delegation checks.
- SQL-backed fixed-window Auth/onboarding rate limits work across processes. Only
  HMAC address buckets are stored. Trusted proxy/address resolution is a REQUIRED
  injected dependency; arbitrary Forwarded/X-Forwarded-For cannot establish identity.
  A process-local SDK limiter alone is not a sufficient deployment-wide control.

All these methods are local/tested implementations, not activated live services.

## Consolidated proposed database package

`milestone-a-package.json` pins exact SQL hashes in this order:

1. `milestone2-security-candidate.sql`: trusted pgcrypto 1.4/private schema, NOLOGIN
   Auth/verifier roles, empty protected context-key table, context/permission helpers,
   role-specific hierarchy reads and four-model Auth policies. Archived-role fix.
2. `milestone2b-invitation-candidate.sql`: explicit invitation grant intervals,
   NOLOGIN access owner, identity/key locks and atomic acceptance. Archived-inviter fix.
3. `milestone-a-onboarding-candidate.sql`: NOLOGIN onboarding owner; five private
   FORCE-RLS tables (recipes, operators, intents, challenges, rate limits); provisioning,
   recovery, invitation authoring/revocation, membership/property revocation and self-access.
4. `milestone-a-tracking-candidate.sql`: private
   `drizzle.security_activation_batches` recording bundle hash, target and foundation
   hashes. No fabricated entries in the original Drizzle foundation journal.

Compiler retains all gates/postconditions, strips only top-level wrappers, and emits
ONE READ COMMITTED transaction without COMMIT. Execution core verifies identity,
provider/default baseline, 29 FORCE-RLS tables, five restricted NOLOGIN roles,
16 security-schema functions, no PUBLIC policies and matching history BEFORE its
single COMMIT. All policies/grants are role-specific. Empty approval/key tables
confer no authority. Trusted extension-owned functions/Neon defaults are not altered.

`scripts/milestone-a-package.ts --check/--plan` has no driver, environment loading or
execution command. `scripts/lib/milestone-a-execution.ts` is a tested injected core,
not a remotely enabled CLI. Its approval reference is a trace record, not a credential
or substitute for explicit founder authorization. Remote operator integration still
requires separately approved direct-connection/TLS binding and execution approval.
Do not paste SQL manually or reuse the historical Phase 1 runner.

Excluded: Package B/PUBLIC TEMP, LOGIN/passwords, key provisioning, operator/recipe
approval rows, users, business seeds and operational building writes. The separately
unapproved LOGIN candidate now checks the 16-function inventory. Updating its hash
does not authorize execution. Runtime/Auth still reject effective TEMP.

Applied 0000/0001 SQL, snapshots and journal remain unchanged in this milestone.
Custom security DDL/interval additions use separate security tracking. `schema.ts`
still describes the foundation baseline; SQL RPC contracts describe its extension.
Before Milestone B business-schema generation, reconcile the Drizzle head/snapshots
with approved extensions in a forward change. Never apply generated duplicate ALTERs
for invitation intervals or append these custom hashes to the foundation journal.

## Operator provisioning and recovery

Owner must approve named verified operator, immutable recipe/reference, recovery
authority and final-admin policy. No approval rows are seeded. Recipe candidate
requires five minimum company-administration permissions; optional building setup
permissions are explicit. Detailed staff defaults/ceilings remain inactive proposals.
Recipe changes use new approval/version records, not edits to staged authority.

`prepareCompany`/`scripts/operator-company.ts` stage request/company UUIDs, recipient,
recipe, expiry, capability digest and reason reference. Exact retries return the same
request; changed fields conflict. CLI uses private stdin, never secret arguments,
and currently stops BEFORE env/input/connection loading when --prepare is requested.
Offline shape validation uses --check. Help command:

```powershell
node --conditions=react-server --import tsx scripts/operator-company.ts --help
```

No public provisioning route exists. `stageCompanyAndDeliver` stages the same intent
and calls an injected approved sender. Failed delivery leaves a pending request,
not a company/user. Retry only the SAME privately retained capability/intent. Secure
retention/retry of initial delivery capability remains an operator responsibility
until an approved outbox/transport is chosen; no plaintext token is stored in SQL.

Recipient verifies ownership, creates identity if needed, signs in freshly, then
submits original capability. SQL locks company, current key/session/user, operator/
recipe and request, checks current approvals/recipient, creates company/profile/
membership/approved grants, completes request and audit together. Recovery requires
a recovery-enabled operator and stored reason, and adds a verified replacement.
In-place restoration of revoked/suspended membership denies for separate review.
Completed retries never create another admin, regrant access or duplicate audit.
Supplied revocation RPC protects the final effective administrator. This is an INACTIVE
safety candidate, not founder approval of recovery/support policy. Future role/profile
lifecycle functions must preserve this invariant and the same lock order.

## Configuration and operations

Disconnected demos require none of these values. Existing .env.local was preserved.

| Variable | Proposed activated purpose |
|---|---|
| DATABASE_URL | Pooled unitrally_runtime only |
| DATABASE_URL_AUTH | Separate pooled unitrally_auth_runtime only |
| DATABASE_URL_DIRECT | Direct operator/migration/read-only checks; never ordinary runtime |
| BETTER_AUTH_SECRET | Dedicated server-only Auth secret, minimum 32 characters |
| BETTER_AUTH_URL | Exact trusted HTTPS origin, no path/trailing slash |
| UNITRALLY_CONTEXT_KEY_ID | Active, non-secret signing-key identifier |
| UNITRALLY_CONTEXT_KEY | Dedicated 32-byte key, 64 hex characters |
| SECURITY_RATE_LIMIT_KEY | Separate 32-byte bucket key, 64 hex characters |

No NEXT_PUBLIC secrets, shared Auth/context/rate key or owner fallback. The commented
SECURITY_EMAIL_FROM/TRANSPORT/API_KEY examples have NO implemented transport reading
them: filling them does not deliver email. Founder must select sender/provider.
Trusted proxy policy, secret-manager binding, privacy-safe logging, rate tuning and
rate-table cleanup/retention need deployment review. Never log credentials, recipients,
ownership/reset URLs, signed context or sensitive query parameters.

Key rotation: separately provision approved DB key and same server-secret value,
verify non-secret ID/validity metadata, switch signer, drain deployments, retain only
reviewed TTL/drain overlap, expire old key. No expired-key fallback. Incidents expire
affected validity and drain pools; NOLOGIN alone does not terminate existing sessions.
No real keys were generated. SQL's full-byte comparison is NOT proven constant-time;
independent DL-P1-022 crypto/timing review remains mandatory.

Auth credentials are a trusted identity authority: compromise can impersonate an
existing member. Role separation does not remove that risk. Signer/server compromise
is also outside protection against client identity spoofing and ordinary SQL injection.

## Fresh live evidence and remaining approvals

SELECT-only Neon check: damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb,
operator/session neondb_owner, PostgreSQL 18.6 (fd34222), TLS verified, read_only=on.
22 foundation tables FORCE RLS; zero policies, companies or Auth users. Only
unitrally_runtime exists among application roles: NOLOGIN/NOINHERIT/NOBYPASSRLS,
no elevated attributes or memberships. Creator ADMIN membership for neondb_owner has
SET/INHERIT false. Same four default-ACL records; btree_gist 1.8 installed privately;
trusted pgcrypto 1.4 available/uninstalled. Security/crypto/onboarding schemas absent.
ACL/schema/default/membership fingerprint:
`ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`.
No remote write. This is NOT live verification of uninstalled candidate functions.

Local results are in the tracker. PGlite has one backend; queued/upsert and concurrent
caller pool-contract tests do not prove independent PostgreSQL pool/revocation races.
No native postgres/initdb/pg_ctl was found on PATH or the checked standard installation
directory. A real multi-session rehearsal remains required before activation.

Remaining: exact-package/crypto/ownership review; named operator/recovery/recipe and
actual staff ceilings/durations; email sender and trusted-proxy resolver; forward
Drizzle reconciliation; approved remote runner binding and THIS security transaction;
separate PUBLIC TEMP impact/key/password/LOGIN decisions; real restricted-session,
cross-tenant/property, pool reuse, concurrent accept/revoke, reset/logout/audit tests.

Before-COMMIT failures roll back. Lost COMMIT is UNKNOWN even if later ROLLBACK
acknowledges. No automatic retry/reset/drop. Reconnect read-only, compare custom
history/hash, exact objects/roles/ACLs and original journal; obtain reviewed recovery
or forward plan. Reapplication is rejected. Never remove the foundation to recover.

References: [PostgreSQL 18 locking](https://www.postgresql.org/docs/18/explicit-locking.html),
[Better Auth options](https://better-auth.com/docs/reference/options). Pinned installed
SDK and actual offline adapter/SQL tests govern compatibility evidence.
