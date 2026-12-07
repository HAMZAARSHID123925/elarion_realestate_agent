# Phase 1 / Milestone E — final activation and acceptance plan

Status: PROPOSED — NOT APPROVED; live activation NOT READY. Date: 2026-10-29.
Milestone E supersedes D's assembly/executor/worker/reconciliation gaps below;
all founder policies remain unchanged. This is the single current approval plan.
This is the single current A/B/C integration plan, not a second set of SQL
candidates. Existing milestone guides preserve their implementation evidence.
No policy, credential, email provider, role default or remote write is approved here.

## Development versus production/pilot readiness

Latest founder instruction: develop against the confirmed disposable Neon target
with synthetic identities/companies only, no public signup, customer data,
external email or deployment. This separates acceptance levels; it does not
authorize any remote SQL, credentials, keys or accounts. The original full-live
checklist remains the production/pilot path, not an assertion that all production
operations must be configured before isolated development tests.

| Level | Required evidence / remaining boundary |
|---|---|
| Local composed development | Executable `tests/database/development-integration.test.ts`: actual Better Auth enrollment/login plus stored company activation, building services, encrypted invitation worker, scoped staff/dashboard, replay/revocation and atomic audit in one embedded PostgreSQL database. PASS. Single-backend queued calls and fresh repository construction are not native races, browser refresh or persistent Neon evidence. |
| NOLOGIN development security installation | Frozen seven-file assembly and guarded executor; fresh exact target/baseline/ACL checks; explicit exact-scope installation authorization. No recipes, keys, logins or users. Hash/transaction/postcondition/reconciliation tests pass. This is the next bounded write request, not full application activation. |
| Restricted Neon development login/CRUD | Separately reviewed effective TEMP resolution, approved restricted runtime/Auth/mail credentials and ephemeral development keys, synthetic-only operator/admin/role fixtures, verified transport, guarded composition binding and real independent-session acceptance. Not authorized or active. No owner CRUD or FORCE RLS bypass permitted. Native rehearsal target remains unavailable locally; do not claim native safety evidence until actual execution. |
| Customer pilot / production | Real operator/recovery identities and role policies, sender/provider/domain, production key custody/rotation, qualified independent security review, recovery/retention/hosting/release approvals and live operational acceptance. These are not inferred from disposable development tests. DL-P1-022 still remains unapproved; automated evidence is not independent review. |

Development-only test configuration (a proposal for isolated fixtures, **not** a
real-policy approval): `.invalid` identities; operator recipe valid one hour,
no recovery authority; verified first admin with the existing five administration
plus eleven building/executive keys; manager six property-only keys, no implicit
delegation; grant end one hour, invitation 30 minutes; Auth session one hour/update
age five minutes; same-origin local memory email sink. No audit.read/export or
later modules. Extending this fixture to Neon requires explicit synthetic
record/key/credential approval; current local tests are not a remote seed script.

The sink is explicitly injected, bounded to 100 messages/15 minutes, `.invalid`
recipients and trusted HTTPS origins/paths. Messages are consumed in process,
never sent externally or exposed by a route, and production use fails closed.
It is not a durable mail provider or a production delivery acknowledgement.

Independent human review remains a production/pilot prerequisite under the latest
request. Development must still pass the actual cryptographic/RLS/role/transaction
safety checks and account for untested native races. No prior pending security
decision is marked approved, and no frozen operator interlock is relaxed.

**Single next bounded authorization request:** approve only the existing seven-file
NOLOGIN installation on damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb,
bound to bundle `da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae`,
assembled SQL `e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348`
and operator `ff9f0184df6ab9fc35db00ef74855d2bc790f444c2308337d7e5d5bba7d6359f`.
Expected scope is the existing private security/crypto/onboarding/building/staff
helpers, trusted pgcrypto 1.4, restricted role ACLs/policies, encrypted outbox and
activation tracking, ending with 30 forced-RLS tables/eight NOLOGIN roles. Original
foundation journal/provider defaults must stay unchanged. It excludes Package B,
login/password/key activation, recipes, users/data, emails and deployment.

After authorization, use only the existing exact approval record and guarded
executor, which repeats target/baseline checks under one transaction, locks and
postconditions before COMMIT. Reconcile independently read-only afterward. Any
failure stops; uncertain COMMIT is reconciled without retry/reset/drop. Native
independent-backend races and real restricted-login/TEMP/transport remain unverified
development acceptance prerequisites, not hidden claims made by installation.

Current local configuration evidence (names/status only): `.env.local` exists and
is ignored/untracked. DATABASE_URL and DATABASE_URL_DIRECT are populated, but the
pooled URL does **not** name unitrally_runtime and must not be used for business
operations. DATABASE_URL_AUTH, DATABASE_URL_MAIL, BETTER_AUTH_SECRET, BETTER_AUTH_URL,
UNITRALLY_CONTEXT_KEY_ID, UNITRALLY_CONTEXT_KEY, SECURITY_RATE_LIMIT_KEY and
UNITRALLY_DELIVERY_KEYRING are absent. No values were printed or changed. Do not
replace them with owner fallbacks; provision/bind restricted development values
only under the subsequent explicit credential/key approval.

## Verified baseline and exact target

Fresh SELECT-only verification during Milestone D returned FOUNDATION_BASELINE_PASS:
Neon project damp-sun-42828904, branch br-solitary-dawn-b400xlnv, database neondb,
operator/session neondb_owner, PostgreSQL 18.6 (fd34222), verified TLS and read_only=on.
22 foundation tables all ENABLE/FORCE RLS, zero policies, zero companies/Auth users.
unitrally_runtime remains NOLOGIN/NOINHERIT/NOBYPASSRLS without elevated attributes;
operator creator ADMIN membership has SET/INHERIT false. Only the two original
foundation journal hashes are present. No security/onboarding/buildings/staff schemas
or activation history have been installed. btree_gist 1.8 is installed in its private
schema; trusted pgcrypto 1.4 is available and uninstalled. Provider/default baseline:
`ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`.

Run `npx tsx scripts/security-readonly.ts` again immediately before any approved write.
Any target, inventory, journal, membership or ACL difference stops execution. Do not
update a baseline simply to pass. This probe is evidence of the foundation only,
not live acceptance of uninstalled helpers or an authorization to execute them.

## One exact security assembly

`npm run activation:check` reads existing manifests, verifies ordered prerequisites,
the applied foundation hashes and all seven candidate hashes. It cannot load secrets,
connect, execute, write SQL files or activate routes. `compilePhase1Activation()`
reuses A's compiler and appends unchanged B/C plus the new E worker body, retaining all seven gates
and all candidate postconditions. Only outer transaction wrappers are removed.

| Order | Existing SQL candidate | SHA-256 |
|---|---|---|
| 1 | milestone2-security-candidate.sql | 61251c00b7880f819a836138aff1b8771a6fd547ab461c015acddc462b3efbbd |
| 2 | milestone2b-invitation-candidate.sql | a0068fe2122901f9288fdf2f023ceb6eb26d803077a2f974e3c741a48bf8924b |
| 3 | milestone-a-onboarding-candidate.sql | 9118b5f53e4767908ae5b42efccd36b6e54b361f3f00c136a531495d868573fe |
| 4 | milestone-a-tracking-candidate.sql | cda287256d8bd213a8a9bb1743511b2dfab7eb2709451bb5e091bfbc806ee6f6 |
| 5 | milestone-b-buildings-candidate.sql | 311fc50da40d558cd357b5fa61e89fce94123d26c641b7694b22b7b4a6c4b350 |
| 6 | milestone-c-staff-candidate.sql | 9785f9a9ac3759fc9ef76fc1cbbaa8fad6f21afd77fbb44bb81d5d116dc12c40 |
| 7 | phase1-worker-candidate.sql | 8c678bf72a134b21ffbd30c6e6f664fc49eba37fef859866f0106d7ae38017d2 |

Aggregate name/hash bundle: `da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae`.
Assembled SQL: `e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348`.
Approval must bind BOTH values and the target. A compiler/candidate change requires
new hashes and review. Do not use the historical A executor for the whole assembly:
its 29-table/five-role postconditions do not describe B/C.

Assembly has one READ COMMITTED BEGIN, fixed local search_path, candidate timeouts,
and NO COMMIT. A's private tracking table records A's existing bundle; four added
INSERTs record B, C, E worker and PHASE1_FINAL_ACTIVATION using the same target/foundation evidence.
No new duplicate tracking table or fabricated Drizzle journal entries are generated.
The operator integration verifies those five exact history rows and all
postconditions on the SAME connection before issuing one COMMIT. No remote executor
has been invoked for writes in this task. Partial or previously installed packages require reconciliation;
the assembly is not an idempotent upgrade runner and must not be replayed.

Expected scope: trusted pgcrypto 1.4 in unitrally_crypto; private unitrally_security,
unitrally_onboarding, unitrally_buildings and unitrally_staff; seven new restricted
NOLOGIN roles in addition to existing runtime; context key table, five onboarding
tables, security tracking and encrypted invitation outbox (30 protected tables total).
Application/Auth grants are only those in the pinned candidates. Hierarchy runtime
SELECT is forced-RLS protected; ordinary runtime has no raw business DML or outbox,
audit, credential or key reads. Fixed privileged RPCs authorize current identity and
scope before mutation plus audit. Helper-role true policies are trusted internal
authority, not proof of user authorization. Empty key/operator/recipe tables grant
no authority. No users, business seeds, LOGIN/passwords, Package B or provider changes.

## Definitive operator checklist

Use [the founder approval sheet](../PHASE_1_FOUNDER_APPROVAL.md), section
"Definitive first-activation checklist", as the single execution sequence. The
sections below retain technical package details, contracts and recovery evidence;
they are not additional approvals or a second activation package.

## Integrated local application and email contracts

`src/server/activation/prepared-application.ts` joins existing restricted Better Auth,
ownership/provisioning/onboarding and shared operations. Required dependencies are an
approved sender and durable limiter, verified restricted SecurityConnection and a
company-bound encrypted outbox factory. It is not imported by active routes and does
not open a socket on construction. Existing getAuth/getOnboardingRuntime/
getBuildingRepository/getStaffRuntime code interlocks remain unchanged.

`operations.ts` resolves a fresh verified session for EVERY building/staff/dashboard
call, parses typed input, uses existing services and one guarded transaction per
operation. The browser cannot inject actor, principal, role ceiling or SQL. No session
or scoped repository is cached across requests; no failure selects demo data. Current
SQL membership/grant/delegation checks remain authoritative and audit is transactional.

`staff/invitation-delivery.ts` consumes the existing AES-256-GCM envelope through
injected keyring/current-intent/sender contracts. It binds company/request/key-ID AAD,
validates version/digest/expiry and takes the recipient only from fresh stored-intent
evidence. Missing/invalid evidence denies; revoked authority suppresses. Old key IDs
may resolve only through retained approved keys; no latest-key fallback. The provider
gets a stable company/request idempotency key, and capabilities stay in URL fragments.
No token/recipient/provider errors are returned or logged. Transport success means
submission only, not inbox delivery. Unknown outcomes are never automatically retried.

Milestone E adds an inactive restricted worker adapter and forward SQL candidate:
unitrally_mail_runtime is NOLOGIN with no memberships, ownership or raw table access.
Only claim_delivery, delivery_intent and finish_delivery EXECUTE is granted. Existing
staff owner owns these fixed-search-path definer functions. Pending rows are claimed
with FOR UPDATE SKIP LOCKED, an opaque lease token and two-minute validity.
Current intent uses the company lock and stored-inviter/grant/ceiling checks from
invitation acceptance. Wrong lease, expired/revoked/superseded/consumed intent or
revoked authority cannot expose a recipient. Finish requires the exact lease.
Leased work is NEVER automatically requeued, even after timeout; unresolved leases
require independent provider/DB reconciliation. Submitted means API submission,
not delivery to an inbox. Raw outbox/credential data remains inaccessible to worker.
This is new unexecuted SQL requiring review, not an approved worker role or sender.
Revocation racing an external email cannot retract delivered bytes; acceptance always
rechecks current authority. JavaScript strings cannot promise secure memory erasure.
Auth verification/reset and operator bootstrap reuse their existing sender contracts.

## Exact configuration and founder choices

Demos need no environment values. Proposed activated configuration remains:
DATABASE_URL (restricted pooled runtime), DATABASE_URL_AUTH (separate restricted pooled
Auth), DATABASE_URL_DIRECT (operator only), BETTER_AUTH_SECRET, BETTER_AUTH_URL,
UNITRALLY_CONTEXT_KEY_ID, UNITRALLY_CONTEXT_KEY and SECURITY_RATE_LIMIT_KEY. No new
environment flag activates code. Outbox keys and email transport are injected; no
unselected provider variable or credential was invented. Preserve .env.local.

The single [founder approval matrix](../PHASE_1_FOUNDER_APPROVAL.md)
records recommendations, alternatives, operational impact and bounded blocking
gates. All rows remain pending. Technical review gates are listed separately.

Current five-key admin and property-reader/manager proposals remain INACTIVE. No
permission follows from a title, and audit reads remain unavailable. Business field
catalog/address/timezone policy gates from the Decision Log remain unchanged.

## Acceptance and recovery

| Acceptance | Pass / required denial |
|---|---|
| First admin | Verified intended recipient activates once; retry changes nothing; public signup and unapproved operator deny |
| Login/recovery | Verified active identity signs in/out; expired/revoked/unverified sessions and replayed reset/ownership tokens deny |
| Tenancy/property | A cannot list/mutate B; unassigned property, forged IDs/unsigned GUCs and private/helper/raw SQL access deny |
| Delegation | Exact current role AND permission ceiling AND own permissions; self/admin/onward/unrelated targets deny; revoked inviter cannot accept |
| Persistence | Optional real block, mandatory floor, scoped unit CRUD; cross-parent/archive violations deny atomically |
| Concurrency | Two independent sessions create same normalized unit: exactly one commit; revoke-vs-write and archive-vs-child ordering produce no unauthorized later commit |
| Audit/pool | Forced audit failure rolls back mutation; connection reuse/rollback cannot carry old identity; subsequent request sees revocation |
| Dashboard/UI | Real authorized distinct active counts with archive exclusions; desktop/mobile drill-down scope matches counts; unreadable is not fabricated zero |
| Delivery | Committed leased intent only; bad key/digest/scope/expiry/revocation suppresses or denies; provider ambiguity requires reconciliation |

Offline PostgreSQL exercises SQL and actual SDK flows; a single embedded backend
cannot prove independent PostgreSQL scheduling or Neon pool/TLS/Auth/mail behavior.
Live tests have NOT run. Each successful development acceptance needs date, package
hash, actor/scope references, expected denial and non-secret independent evidence.

Pre-COMMIT failure: ROLLBACK and stop; no reset/drop/automatic retry. Lost COMMIT:
UNKNOWN even if a later ROLLBACK returns; reconnect read-only and compare exact
history hashes plus objects/ACLs/functions/roles, then obtain a reviewed recovery plan.
After confirmed installation: disable composition, drain pools and delivery work,
revoke compromised keys/credentials through approved procedures; preserve queued
capabilities and audit history. Candidate removal needs dependency-aware review;
never drop foundation tables, edit provider ACLs or delete tracking to force a retry.

## Release status

No live activation, credentials, accounts, email, Package B, commit, push or deployment
occurred. CI now includes offline database/security tests, demo tests, Drizzle checks
and the consolidated hash check in addition to format/lint/types/build/browser tests.
The existing large uncommitted A/B/C worktree is preserved. Main release requires
review of all intended files, secret exclusion, remote/history inspection and separate
authorization. Phase 1 end-to-end/live completion is NOT READY pending these gates.

Fresh local evidence: format/lint/strict TypeScript/build PASS; offline database/
security 96/96 PASS; synthetic demo 3/3 PASS; desktop/mobile browser 26/26 PASS;
Drizzle consistency, consolidated hash check and Git whitespace PASS. Initial local
fixture/typing errors were fixed before these successful runs. Native PostgreSQL
multi-backend tooling was unavailable on PATH. Hosted CI and live authenticated
acceptance have not run; no deployment/release claim follows from these results.

## Milestone E executable package and forward reconciliation

The offline checker remains non-executing. The separate operator CLI is now
`scripts/execute-activation.ts`; it has --check, --reconcile and --execute modes.
Only --check and SELECT-only --reconcile were run during Milestone E. No approval
record is approved and no execution mode was invoked.

`phase1-execution-package.json` pins the operator, compiler, core, validation and
transitive local execution sources. The CLI verifies every byte hash before opening
a connection. The approval example contains only non-secret hashes and empty
reference/date, with status PROPOSED_NOT_APPROVED; it cannot authorize execution.
Changing code, SQL or a manifest requires regenerating/reviewing the affected hashes
and obtaining a new approval record. A record is trace evidence, not human consent.

Frozen execution sources/manifests are LF-enforced in .gitattributes, so integrity
checks use identical bytes on Windows and Linux CI. Source normalization does not
change SQL contents, approvals or executed migration history.

After all review gates and separate explicit founder write approval, an operator
may prepare an APPROVED copy outside tracked specifications with exact bundleHash,
sqlHash, operatorHash, baseline, reference and approvedAt. Future commands:

```powershell
# Offline integrity only
npx tsx scripts/execute-activation.ts --check
# Independent SELECT-only reconciliation
npx tsx scripts/execute-activation.ts --reconcile
# DO NOT RUN before explicit exact-package authorization:
npx tsx scripts/execute-activation.ts --execute --approval-file <approved-record-path>
```

The direct URL must resolve to neondb as neondb_owner; TLS certificate/hostname and
selected channel binding are checked. Core first uses a read-only transaction to
check exact target/operator/version, baseline fingerprint, full 22-table inventory,
forced RLS, zero policies, safe single runtime role, empty application tables and
the exact original journal. Write transaction then locks all foundation tables,
rechecks identity/baseline/data/journal before sending any candidate body, retains
all seven candidate gates and evaluates combined postconditions before one COMMIT.
Provider/non-application default evidence must remain unchanged. New helper-owned
default ACLs are expected. No credential, key, recipe, operator, public signup or
application account is provisioned by this transaction.

Exact postconditions: 30 forced-RLS tables, eight restricted NOLOGIN roles, security
functions 16, building functions 4 and staff functions 10; no PUBLIC application
policy/function EXECUTE; fixed definer search paths/owners; five exact custom tracking
rows with target and original foundation hashes; runtime/Auth/mail raw-data boundaries.
The existing candidate-specific guards retain private-helper/token/ownership checks.
Any SQL/verification failure rolls back and stops. Lost COMMIT is UNKNOWN: use a NEW
direct read-only connection and --reconcile. It either proves matching full installation
or untouched foundation, otherwise fails closed. Never retry an unresolved operation.
Native independent-session acceptance is still required; matching installation alone
does not prove the application's permission or email workflows work live.

The TypeScript Drizzle model now includes the two already-candidate-owned invitation
grant interval columns/check. `db/activation-head/0002_snapshot.json` is a separate
FORWARD GENERATION BASELINE, not an applied migration/journal entry. SHA-256:
`3797f709bb1404ac389feaeb2f2b6857d471863b9309618a5c5fe512e4ec2143`.
`npm run db:reconcile` compares the model against the original snapshot: only those
two columns and the matching date check may differ. `npm run db:generate` diffs from
the forward head, so it cannot generate duplicate interval ALTERs. Current result:
no forward changes. Further changes create a non-overwriting reviewed candidate in
db/forward-candidates, never touch the original journal or execute SQL. Private
security tables/functions/policies remain custom SQL-owned, tracked by the security
manifest/catalog checks; they are intentionally not a Drizzle push target. Never use
raw drizzle-kit push/migrate/generate against the old foundation head for activation.

## Worker configuration, keys and concurrency rehearsal

New optional server-only names: DATABASE_URL_MAIL and UNITRALLY_DELIVERY_KEYRING.
The existing SECURITY_EMAIL_TRANSPORT/FROM/API_KEY examples now have an inactive
Resend candidate implementation. All mail values absent means inactive; partial or
wrong-role/endpoint configuration fails closed. Runtime/Auth/mail URLs must use the
same pooled endpoint/database, each with its exact distinct role. A direct operator
URL cannot substitute for any of them. Credentials do not start a worker or unlock
the application. No job/route/cron was registered and no live email was sent.

The delivery keyring secret is JSON with active key ID and 1–8 unique entries:
id, hex (32-byte key encoded as 64 hex characters), notBefore and notAfter. An active
validity interval is required; duplicate IDs/material, expired/zero/shared keys deny.
Lookup by recorded old key ID is explicit with no fallback. Stage with active key;
retain decryptable old keys until queued leases are reconciled. Review rotation,
queue retention and incident response before removing keys. Never paste a real
keyring into Git or browser values. JavaScript strings are not securely erasable.

Resend is a recommendation only, not a selected/approved provider. Its official
[idempotency documentation](https://resend.com/docs/dashboard/emails/idempotency-keys)
and [implementation notes](https://resend.com/blog/engineering-idempotency-keys)
describe header-based deduplication. The adapter uses a fixed HTTPS endpoint,
15-second timeout, redirects denied and stable company/request idempotency key;
success requires a provider submission ID. It neither logs error bodies nor retries.
Provider deduplication is bounded; it is not an exactly-once delivery guarantee.

`npm run test:multisession` is an opt-in LOCAL-only native PostgreSQL 18 probe.
It reads only UNITRALLY_NATIVE_TEST_URL and UNITRALLY_NATIVE_TEST_CONFIRMATION, not
Neon URLs. Target must be loopback and database unitrally_native_test, with explicit
confirmation unitrally-native-disposable. It proves distinct backend PIDs before
creating a uniquely named retained probe table and racing duplicate inserts. It
never resets/drops existing objects. Guard tests reject Neon/remote targets and a
size-one backend queue. Native tools/approved local target were unavailable here:
the real probe and full UnitRally multi-backend races were NOT run. This infrastructure
does not substitute a generic unique-index race for actual authorization/lock tests.

Before live application activation, rehearse actual revoke-vs-write, archive-vs-child,
duplicate normalized units, invitation replay and worker SKIP LOCKED/lease contention
under independent restricted sessions. Then run the existing acceptance matrix on
the approved development branch with separately authorized synthetic users/data.
No test fixture here is an approved admin recipe or a customer-data seed.

## Final security gates handoff

The existing [founder sheet](../PHASE_1_FOUNDER_APPROVAL.md) now maps F01–F18
to confirmed mechanisms, pending policies, operational inputs and separately
authorized writes. No statuses changed. The focused
[independent reviewer handoff](phase1-independent-review.md) records exact review
boundaries and reproduction commands, without duplicating approval or SQL packages.

`npx tsx scripts/rehearse-security-concurrency.ts --check` validates the frozen
package and inventories six actual domain scenarios offline. `--run` requires a
separate empty disposable loopback PostgreSQL 18 cluster/database and explicit
local confirmation. It proves distinct backends and uses synthetic actual-SQL
fixtures, including a revocation waiter observed through pg_blocking_pids. It
retains all local fixture state; never resets/retries or loads Neon credentials.
Offline fixture installation is tested, but **native execution remains NOT RUN**
without that environment. SET ROLE fixtures do not replace real restricted LOGIN,
PUBLIC TEMP, TLS, worker-lease and archive/child acceptance. T01 qualified human
review and T02 native concurrency remain open; this task grants no write consent.

## Milestone F — consolidated development activation request (pending)

### Recovered implementation and current evidence

The seven-file NOLOGIN installation is complete; do not replay it. Fresh read-only
reconciliation during Milestone F returned MATCHING_INSTALLATION on project
`damp-sun-42828904`, branch `br-solitary-dawn-b400xlnv`, database `neondb`, PostgreSQL
18.6, operator neondb_owner. Thirty forced-RLS tables, eight restricted NOLOGIN
roles, five custom tracking rows and the original two Drizzle rows were present.
No application/Auth records or operational keys were populated. This is structural
verification, not live authenticated acceptance.

New server-only development composition reuses the existing Better Auth,
onboarding, building/staff repositories, database limiter, encrypted outbox and
restricted worker. Every service checkout verifies the approved database identity.
A synthetic in-memory email sink sends no network traffic. The new local inbox
endpoint requires loopback HTTPS, matching Origin, a fresh session belonging to
exactly development.operator@example.invalid / subject
70000000-0000-4000-8000-000000000001, an unexpired development lease and an
@example.invalid recipient. It returns consumed synthetic capability links only
to that operator; never log these responses. Operator-session revocation withdraws
inbox access; removing a company grant alone does not revoke this distinct utility.
Messages reset with the process. No worker is scheduled automatically.

`src/server/development/approved-binding.ts` still returns null. Environment
configuration alone cannot enable login, worker execution or persistent routes.
The proposed development factory rejects production, non-loopback HTTPS, external
email configuration, wrong service roles/targets, missing or shared key material,
and leases outside five minutes to 24 hours. Existing demo routes stay separate.

### One scope for explicit founder authorization

All items below are PROPOSED, not approved. Recommended initial lease: one hour.
This development-only exception does not approve production policies F01–F18.

1. Confirm no disconnected service depends on PUBLIC-only TEMP. Revoke only
   PUBLIC TEMP on neondb in the new Milestone F candidate; do not run historical
   Package B. Current LOGIN consumers are cloud_admin, neon_service and
   neondb_owner; neon_superuser also has effective TEMP. Read-only ACL/membership
   checks prove these four preserve TEMP without PUBLIC. Session inventory cannot
   prove the absence of disconnected consumers. No managed role/default changes.
2. Enable only existing unitrally_runtime, unitrally_auth_runtime and
   unitrally_mail_runtime with independent SCRAM credentials, finite VALID UNTIL,
   connection limits 6/6/2, NOINHERIT and NOBYPASSRLS. Five helper owners remain
   NOLOGIN. No ownership or application-data grant expansion.
3. Generate independent development-only secrets privately after approval: service
   passwords, Better Auth secret, context MAC key, rate-limit key and AES-GCM outbox
   keyring. Never put secrets in argv, logs, Git or browser configuration. Treat
   SCRAM verifiers as secrets too; verify provider logging/redaction before use.
   Store admin credentials separately from the application environment. Insert
   only context key development-f-v1 with 30-second assertion maximum lifetime
   and bounded expiry. Preserve rotation by key ID; never reuse material.
4. Create one synthetic verified bootstrap operator with subject ...0001 and
   credential account ...0002 using the pinned SDK password hash. This explicit
   maintenance bootstrap exception is not public signup. The scoped bootstrap
   plan temporarily grants owner SET access, adds one owner-only key INSERT
   policy under FORCE RLS, inserts the key, removes that policy and restores the
   exact original membership graph in the same transaction. Insert recipe ...0003
   and operator authorization with can_recover=false and at most one-hour expiry.
   Recipe contains the existing five admin and eleven building/dashboard keys;
   no implicit Property Manager delegation. Final-admin protections stay enabled.
5. Permit only synthetic acceptance through ordinary restricted APIs/SDK: two
   companies, two first admins and one manager, plus the bootstrap operator (four
   users total, all @example.invalid); three buildings (two in company A and one
   in B), one optional real block, four floors, at most eight units, twelve grants,
   eight invitation intents, twenty sessions and one hundred audit events. Use
   SYNTHETIC DEVELOPMENT labels. Proposed manager gets only the existing six
   property-scoped recipe keys, no delegation; explicit grant expiry at most one
   hour and invitation expiry thirty minutes. No real users, external email,
   business hard-deletes, seeds outside this scope or database reset.
6. After committed verification, authorize one reviewed central application
   binding, private environment installation, loopback HTTPS and manual bounded
   synthetic worker runs. Keep deployment, production and external mail disabled.
   Stop/drain all application and worker connections at lease expiry; password
   VALID UNTIL and NOLOGIN do not disconnect existing sessions.

### Exact pending package and execution order

The existing installation hashes remain unchanged. The new proposal is separate:

- Manifest: milestone-f-package.json; SHA-256
  `e7ea57e6ae4663a22c7fbbec314cb752e3041d5b50df19cedc425ee403f59c21`.
- Access SQL: milestone-f-development-access-candidate.sql; SHA-256
  `efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5`.
- Eighteen pinned preparation files; `npx tsx scripts/check-milestone-f.ts`
  verifies them offline. executionSupported=false: this is not an execution CLI.

Before execution, complete and review one guarded private operator using these
existing candidates, not another installation package. It must verify exact hashes,
explicit approved lease/scope, fresh MATCHING_INSTALLATION, original journal,
all role/ownership/RLS/helper boundaries, empty fixture/key slots and exact provider
ACL/default/membership snapshots BEFORE any write. Input secret validation happens
before opening the write transaction. No catch-and-retry behavior is permitted.

Use ONE transaction: fixed search_path/timeouts and advisory lock; repeat guards;
parameterized private password/key/bootstrap statements; access candidate body
without nested BEGIN/COMMIT; all precommit checks; one COMMIT. Bind the exact approved
manifest hash and lease using transaction-local settings. The candidate's atomic
PHASE1_MILESTONE_F_DEVELOPMENT tracking row must carry that hash. Check temporary
policy removal, exact restored incoming memberships, three bounded LOGIN roles,
five NOLOGIN helper owners, unchanged service grants and provider defaults, no
runtime TEMP/CREATE, thirty forced-RLS tables and unchanged original journal.
Expected custom tracking count becomes six, not five.

Independently reconcile with a new read-only connection: exact F marker/hash/target,
roles, expiries, ACL delta, memberships, key metadata only (never secret bytes),
synthetic bootstrap IDs, recipe/operator scope and original journal. The frozen
old --reconcile expects eight NOLOGIN roles/five history rows and is not an F-state
reconciler; preserve it unchanged. An F-aware guarded executor/reconciler remains
necessary before writes. If COMMIT acknowledgement is lost, read-only reconcile
first. Matching marker plus exact postconditions means committed; conflicting or
incomplete evidence means STOP. Never automatic retry or reset.

Before COMMIT, any error rolls the whole transaction back. After COMMIT, stop and
drain application/worker pools, then obtain scoped recovery approval to set the
three services NOLOGIN, revoke sessions/operator authorization and rotate compromised
keys/credentials. Do not drop tables or delete audit history. PUBLIC TEMP restoration
requires separate explicit recovery approval; keep services disabled if restored.
Provider defaults must remain unchanged. Existing sessions require separate
termination authority if draining cannot close them.

### Acceptance and remaining gates

Run actual login/logout, verified invitation enrollment/replay/reset, first-admin
provisioning retry, persisted hierarchy after refresh, property-scoped manager
reads/writes, cross-company denial, immediate revocation, unit duplicate race,
atomic audit rollback and authorized dashboard counts. Exercise desktop/mobile
browsers and distinct PostgreSQL backend PIDs. The available embedded PostgreSQL
suite proves functional SQL and queued-session behavior, not independent-backend
concurrency. Native rehearsal remains pending an isolated local PostgreSQL target
or separately approved bounded Neon synthetic operations. Qualified independent
human security review remains outstanding for production assurance; automated
crypto tests do not replace it. No operational secrets have been generated here.

### Milestone F2 — executable operator and Neon-only acceptance tooling

This section supersedes F's missing-executor statements. It changes only the
unapproved F proposal; all seven installed SQL files and their original hashes
remain frozen. No remote credential, key, fixture or TEMP operation was executed.

The pinned F manifest now includes scripts/execute-milestone-f.ts and
scripts/lib/milestone-f-execution.ts. --check is offline; --reconcile opens only a
read-only direct operator connection. --execute requires two private files under
ignored .unitrally/: an explicit approval record and validated private bootstrap
inputs. An approval JSON is a trace record, never a substitute for founder consent.
The F2 private application receipt described below enables only the reviewed loopback development binding; environment values alone cannot enable it.

The executor verifies the frozen original operator package, F source hashes, exact
project/branch/database/operator, original migration history, thirty forced-RLS
tables, helper/function/role boundaries, provider/default grants, object definitions,
ACLs and memberships. A read-only stable catalog fingerprint binds the approval.
Fresh baseline fingerprint observed in F2:
`55851a980a6050e57d51e25c04d35309fe4b66d16adfb1619627bbeb9bca060f`.
Any baseline drift requires review, not replacing the approval hash automatically.

Execution uses one transaction, fixed search_path/timeouts, advisory lock and
application/bootstrap table locks; repeats guards before staging; preserves the
access candidate's guards and postconditions; stages parameterized private inputs;
checks the F marker, exact bounded service roles, restored memberships, removed
temporary key policy and bootstrap metadata before COMMIT. Unchanged provider,
object/ACL/default/journal evidence must hash identically. Existing ADMIN-only
memberships from other grantors are preserved: temporary self-grants are removed,
not the provider's grants. PostgreSQL 18 grantor semantics are covered offline.

A new read-only connection independently reconciles MATCHING_F_INSTALLATION after
commit. Missing/multiple/mismatched markers, role/lease drift, bootstrap mismatch
or different structural evidence fail closed. The credential executor never retries.
Any lost COMMIT acknowledgement is UNKNOWN even if a subsequent ROLLBACK succeeds.
Reconcile first; never infer rollback from a disconnected client. The bootstrap
reconciler intentionally stops after additional acceptance users/records exist;
use acceptance's structural/read-only observer checks then, never replay bootstrap.

#### Configuration and exact command sequence after separate approval

Preserve existing .env.local. Privately create ignored .env.operator.local containing
only DATABASE_URL_DIRECT for the approved owner/direct endpoint; keep it out of the
ordinary Next.js process. F2 does not copy or overwrite existing credentials.
Runtime .env.local requires distinct pooled DATABASE_URL, DATABASE_URL_AUTH and
DATABASE_URL_MAIL with the exact runtime/Auth/mail roles, BETTER_AUTH_SECRET,
BETTER_AUTH_URL (trusted loopback HTTPS), UNITRALLY_CONTEXT_KEY_ID=development-f-v1,
UNITRALLY_CONTEXT_KEY, SECURITY_RATE_LIMIT_KEY, UNITRALLY_DELIVERY_KEYRING and
UNITRALLY_DEVELOPMENT_UNTIL (UTC Z timestamp, first-run recommendation one hour,
maximum twenty-four hours). Keep SECURITY_EMAIL_* unset. Do not disable TLS or
Secure cookies. Service verification occurs on every checkout. The development
factory now rejects new Auth/onboarding/worker/business operations after lease
expiry; still stop/drain pools, because database VALID UNTIL does not kill sessions.

Only after authorization, use private CSPRNG-generated, independent credentials
and key material. The private bootstrap JSON shape is contextKey (32-byte hex),
operatorPasswordHash (pinned Better Auth scrypt hash), and verifiers with runtime,
auth and mail SCRAM-SHA-256 strings. Use independent random passwords, salt and
keys; never derive keys from a password or copy synthetic test vectors. The SDK
exports hashPassword from better-auth/crypto. A qualified operator should prepare
SCRAM verifiers with the installed driver's documented mechanism; never type a
password/verifier into shell arguments or logs. No secret generator runs implicitly.
The expiry is taken from the approved record, not private caller input.

The approval record has exactly: status=APPROVED, reference, approvedAt, expiresAt,
packageSha256, accessSqlSha256, baselineSha256, target={project,branch,database},
scope=F_RESTRICTED_LOGIN_TEMP_PRIVATE_BOOTSTRAP_ONLY, and
 disconnectedTempConsumersConfirmed=true. Approval must be no older than 24 hours.
Use the current manifest hash from the offline checker; the original seven-file
installation approval cannot authorize F. Do not fabricate either approval file.

```powershell
npx tsx scripts/execute-milestone-f.ts --check
npx tsx scripts/execute-milestone-f.ts --reconcile
# ONLY AFTER EXPLICIT APPROVAL AND PRIVATE INPUT REVIEW:
npx tsx scripts/execute-milestone-f.ts --execute --approval-file .unitrally/f-approval.json --private-file .unitrally/f-bootstrap-private.json
# Independent connection, including after an uncertain result; NEVER automatic retry:
npx tsx scripts/execute-milestone-f.ts --reconcile --approval-file .unitrally/f-approval.json
```

The existing access SQL remains the sole TEMP/LOGIN candidate. Historical Package B
is unnecessary and must not run: the narrow alternative revokes only PUBLIC TEMP
on this database while preserving explicit provider grants/defaults. Founder must
confirm disconnected consumer dependencies. Only three service LOGINs, limits
6/6/2, finite credentials, one bounded key/operator/recipe and the atomic F history
row are proposed. Helper owners remain NOLOGIN. SQL password/verifier logging and
provider statement logging must be reviewed/redacted before supplying inputs.

#### Real acceptance commands and bounded fixture prerequisites

scripts/accept-neon-development.ts --check lists scenarios offline. --run has no
embedded dependency injection or fallback: it constructs native pg-backed services,
checks the F installation marker and stable catalog fingerprint, proves exact Neon
identity/TLS/restricted roles, and rendezvous-holds two transactions with distinct
backend PIDs before racing normalized unit inserts. It uses actual SDK sessions,
restricted repositories, encrypted outbox and the local mail sink. An explicitly
READ ONLY owner observer checks audit counts; it never performs business writes.
A precommit-cancellation wrapper delegates verification to the original native
client inside its transaction, then proves both unit and audit rollback.

Prepare two SYNTHETIC DEVELOPMENT companies, verified first admins and a scoped
manager through the existing operator/invitation workflows after approval. Public
signup remains off. No acceptance command silently creates those identities or
falls back to fixtures. The private acceptance JSON requires admin, otherAdmin and
manager (each email/password), companyId, otherCompanyId, assignedPropertyId,
managerRoleId and managerMembershipId. All emails must end @example.invalid.
Manager must initially have exactly the six proposed property-manager keys in the
assigned property, no company keys, delegation or recovery. Use the existing
private onboarding operator to prepare each company with recipe ...0003; deliver
ownership challenges only through the synthetic sink and enroll via the real UI.

Because no role-catalog creation UI exists, --prepare-role is a separate **explicit
privileged synthetic fixture step**, not ordinary business access. It can insert
only one six-key role into an active SYNTHETIC DEVELOPMENT company plus the missing
canonical catalog entries and one atomic audit event. It creates no grant or user.
All IDs are private inputs. It rejects role reuse/non-synthetic companies, locks the
catalog, verifies the exact target/operator, and uses one transaction. On uncertain
commit, SELECT the exact role ID, its six permissions and fixture audit event before
any retry. Never delete/reset to clear a test failure. Ordinary staff assignments,
invitations and all building operations use restricted services, never the owner.

A separate non-secret acceptance approval record has exactly status=APPROVED,
scope=F_SYNTHETIC_ACCEPTANCE_ONLY, reference, packageSha256, baselineSha256 and
expiresAt. This distinguishes acceptance writes from bootstrap writes within the
single requested founder authorization scope. Recommended bounded cap, accounting
for BOTH viewport runs: four users (bootstrap, two admins, manager), two companies,
six buildings, two blocks, eight floors, twelve units, twelve grants, eight intents,
twenty sessions and one hundred audit events. These caps replace the earlier F
estimate; no policy approval is inferred. A failed run retains records; reconcile
and review remaining capacity before a separately approved rerun.

```powershell
npx tsx scripts/accept-neon-development.ts --check
# ONLY AFTER SYNTHETIC ACCEPTANCE APPROVAL; create the one role before manager invitation:
npx tsx scripts/accept-neon-development.ts --prepare-role --approval-file .unitrally/f-acceptance-approval.json --private-file .unitrally/f-acceptance-private.json
# Real native Neon backend test; server-only imports require react-server resolution:
node --conditions=react-server --import tsx scripts/accept-neon-development.ts --run --approval-file .unitrally/f-acceptance-approval.json --private-file .unitrally/f-acceptance-private.json
# Existing trusted local HTTPS app must be running with separately approved binding:
node --env-file=.env.local node_modules/@playwright/test/cli.js test --config playwright.neon.config.ts
```

Run browser persistence before the SDK runner, which ends by logging the admin out
and suspending the manager. playwright.neon.config.ts is opt-in, has no auto-start,
no retries, no ignored certificate errors and no traces/screenshots/videos containing
credentials. It requires the exact manifest-bound unexpired acceptance approval.
It directly verifies a native restricted Neon connection before browser mutations,
uses /secure routes only, and requires building/floor/unit persistence after refresh
on desktop/mobile. Missing approved configuration, inactive binding or unavailable
Neon FAILS; it never calls the demo. The ordinary 26-test suite still tests inactive
boundaries and demo behavior separately. Native Neon acceptance has NOT run here.

Residual limitations: operational TLS/SCRAM credential acceptance, real pooled
backend concurrency and browser persistence require the authorized run. PostgreSQL
cannot expose service password verification to this non-superuser operator; actual
restricted login is the proof. PL/pgSQL timing/key-custody residual risks still need
qualified independent production review. Automated/mocked executor tests are not
live-Neon or independent-human certification. After activation, keep the same drain,
NOLOGIN/session/key recovery procedure; no force retries, schema reset or drop.

#### F2 application receipt — no post-install source rewrite

The earlier F null-binding implementation is superseded by the F2 reviewed receipt
interlock. No receipt exists in this workspace. After explicit founder approval,
successful bootstrap reconciliation and restricted connection verification, the
operator may privately create ignored .unitrally/f-application-authorization.json
with exactly status=APPROVED, scope=F_LOOPBACK_SYNTHETIC_APPLICATION, reference,
packageSha256 and expiresAt (UTC Z). The runtime lease must not exceed the receipt
expiry. This is part of the single requested development authorization, not a new
policy approval or a browser-uploaded flag. Preserve the exact hash; do not edit
source or regenerate the manifest after installation merely to enable login.

The server checks the receipt, manifest hash and every pinned source file, target,
lease and non-production mode before lazily binding existing services. Missing,
expired, malformed or mismatched receipts return null and drain cached runtime
pools. No external delivery worker is scheduled. No operational key is generated
by this binding. A local test constructs only synthetic configuration in an isolated
temporary folder, blocks native connection attempts and verifies absent/expired/
drifted/production denial; it does not create the real workspace receipt.

The manifest additionally pins the frozen original operator sources and its
manifest. Runtime configuration alone cannot bypass this operator-controlled
receipt. The receipt is a trusted local-operator authorization record, not a
cryptographic founder signature: protect the checkout, private directory and
credentials with the user's Windows ACLs. It does not replace PostgreSQL RLS,
verified sessions, scoped grants or per-checkout role/target checks. Never expose
this binding or the synthetic inbox on a public listener. Production refuses it.

#### Current F2 integrity and single approval scope

Target remains damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb.
Current proposed F2 manifest (39 pinned source files):
`22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8`.
Access SQL SHA-256 (unchanged):
`efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5`.
Private bootstrap-plan source SHA-256:
`e521419e6ead7dfa4a7f01d02a79b183a76970e1c0aded9ce71e2a8bbb54097a`.
Synthetic-role fixture source SHA-256:
`d1aeeae2721e5531c764098208f800f328a3276a96671785df56aeb2158ea765`.
Earlier F proposal hashes are historical and cannot authorize this revised package.
The original installed seven-file package and its operator hashes are unchanged.

One requested founder authorization, not yet granted: on this disposable target,
permit the one-hour restricted credential/TEMP/private-bootstrap transaction, its
verified private application receipt, two synthetic company/first-admin workflows,
one audited six-key manager-role fixture and the bounded synthetic acceptance run
(including browser and distinct-backend writes). Preserve helper NOLOGIN, forced
RLS, provider defaults and all production/external-email/deployment exclusions.
Separate narrow machine-readable records distinguish installation, application
binding and acceptance under that one human scope/reference; none is created here.
All three expiry values must match the approved service lease. Confirm disconnected
PUBLIC-only TEMP consumers first. Stop and reconcile after every uncertain outcome.

Development configuration also rejects reused runtime/Auth/mail passwords or reuse
of Auth/context/rate-limit secrets as those passwords. Password-verifier input
alone cannot prove password strength or distinct plaintext secrets with different
salts: the private operator must generate independent CSPRNG credentials and check
that the three URLs match them. No operational key or password generation occurs
implicitly. Run the documented configuration checks before any activation write.

## F2 v2 — retained PUBLIC TEMP development candidate (2026-10-31)

PROPOSED — NOT APPROVED; no remote operation performed. This section supersedes
only the F2 TEMP-revocation prerequisite and v1 receipt/approval shapes for the new
candidate. Historical F2 SQL and manifest remain byte-for-byte unchanged; their
sources are recoverable at Git baseline `67c2734`. Do not execute the v1 SQL from
the revised runner. The seven-file installed security package is not rerun.

Candidate: `milestone-f2-v2-development-access-candidate.sql` and
`milestone-f2-v2-package.json`. The existing executor now validates revision 2,
its fixed parent hash, retained-TEMP policy and every pinned source. Rebuild this
candidate only offline with `npx tsx scripts/generate-f2-v2-manifest.ts`; any later
source change requires a new hash review and approval, never an automatic retry.

Changed invariant: service roles retain the existing effective TEMP inherited
through PUBLIC. No database grant/revoke, provider-role change, token_roles change,
Package B, application grant or schema migration occurs in v2 access SQL. All
other denials remain: non-owner, NOINHERIT/NOBYPASSRLS, no outgoing role memberships,
no permanent schema/database CREATE, no owned objects/role settings, exact table
and function access, FORCE RLS, fixed helper search paths, signed transaction
identity, current membership/delegation checks and transactional audit. Baseline
fingerprinting now includes PUBLIC TEMP rather than excluding its expected delta.

TEMP is not an RLS bypass. Qualified application relations and helper calls plus
`search_path=pg_catalog,pg_temp` prevent temporary lookalikes from substituting
trusted application objects. PostgreSQL explicitly recommends placing pg_temp last
in SECURITY DEFINER search paths: https://www.postgresql.org/docs/18/sql-createfunction.html
The fixed hashed helpers and dynamic SQL identifiers still require their existing
security review; arbitrary unqualified application SQL is not permitted.

Residual risk is real: a credential holder can create temporary objects and consume
CPU/storage, including by direct connections outside application timeout controls.
TEMP is NOT denied, NOINHERIT does not remove PUBLIC grants, and no per-role negative
TEMP grant exists. Existing ownership/schema checks still reject a contaminated
checkout; they are not a resource quota. Fixed application queries, bounded pools
and statement timeouts reduce ordinary application exposure but cannot contain a
compromised SQL credential completely. Accept this only on the disposable synthetic
development target for at most one hour. This is not production approval or an
independent human cryptographic/security certification.

### Exact authorization and execution sequence

1. Run `npx tsx scripts/execute-milestone-f.ts --check` offline. Before any write,
   use `--reconcile` against the confirmed dedicated target to obtain a NEW full
   baseline hash. Old baseline hashes excluded PUBLIC TEMP and cannot be reused.
   Target: project damp-sun-42828904, branch br-solitary-dawn-b400xlnv, neondb.
2. Obtain explicit bounded v2 authorization. The ignored private approval has
   status APPROVED, reference, approvedAt/expiresAt UTC Z (5 minutes < remaining
   lease <= 1 hour), exact packageSha256/accessSqlSha256/new baselineSha256,
   exact target, scope `F2_V2_RESTRICTED_LOGIN_RETAIN_TEMP_PRIVATE_BOOTSTRAP_ONLY`,
   and `retainedTempRiskAccepted: true`. Old approval shapes are rejected.
3. Only after approval, privately prepare independent service credentials and
   isolated development signing/session/outbox/rate-limit keys. No secret belongs
   in CLI arguments, logs, this guide, Git or the manifest. Private executor input
   retains the existing contextKey/operatorPasswordHash/three SCRAM verifiers.
4. Execute the existing guarded runner with `--execute --approval-file
   .unitrally/f2-v2-approval.json --private-file .unitrally/f2-v2-private.json`.
   It performs read-only preflight, then one transaction: fixed search path,
   timeouts, advisory lock, existing-table locks, repeated complete baseline checks,
   v2 SQL, existing parameterized private bootstrap and precommit postconditions.
   Scope: three existing service LOGIN identities (6/6/2 limits, exact lease),
   existing bootstrap operator/recipe/key staging, and the v2 tracking marker.
   Bootstrap temporarily grants operator SET on an application helper role and
   creates/removes the narrow key-insert policy inside that transaction; final
   membership and policy catalogs must equal prestate. No provider role is changed.
5. Reconcile independently on a NEW connection using the same approval file.
   Require exact v2 marker, role lease, original journals, 30 forced-RLS tables,
   helper/data boundaries and unchanged full database/provider/default ACL evidence.
   Existing application rows or a different/partial activation stop execution.
6. Only after reconciliation and restricted service login verification, create the
   existing ignored application receipt with scope
   `F2_V2_LOOPBACK_SYNTHETIC_APPLICATION`, tempPolicy `F2_V2_RETAIN_PUBLIC_TEMP`,
   exact new packageSha256, reference and expiresAt. This receipt and every pinned
   source are revalidated on each retained-TEMP service checkout. Expiry, missing
   receipt, production NODE_ENV, source drift or an unsafe role fails closed.
7. Existing invitation-only workflows may then create the approved two synthetic
   companies/four total synthetic subjects (including bootstrap operator) and
   acceptance data. No real customer or external email. Acceptance receipt scope
   is now `F2_V2_SYNTHETIC_ACCEPTANCE_ONLY` and binds the new package hash. Run
   existing opt-in browser persistence before the SDK runner that revokes sessions.
   `npx tsx scripts/accept-neon-development.ts --check` stays offline; actual
   acceptance still requires the explicit synthetic-data approval. Neither an
   embedded fixture nor a passing dry-check proves live Neon functionality.

### Failure, rollback and recovery

Before COMMIT, failure rolls back the entire transaction. On lost acknowledgement,
label UNKNOWN, stop services and reconcile SELECT-only using a NEW connection;
never retry writes automatically. MATCHING_NOLOGIN_INSTALLATION means no activation
committed; MATCHING_F_INSTALLATION means the exact v2 bootstrap committed. Acceptance
records change bootstrap counts: use the separate service-state/acceptance observer,
not a fresh bootstrap retry. Mixed state or mismatched marker is an operator incident.

Expiry/NOLOGIN does not kill existing sessions. For a committed incident, separately
authorize stopping and draining all app/worker pools, disabling only the three
service roles, invalidating development keys and sessions and rotating secrets.
Terminate remaining service backends only through an authorized operator/provider
with the required capability; do not assume neondb_owner can kill every session.
No DROP/reset, automatic cleanup, provider ACL repair or PUBLIC TEMP restoration
belongs to recovery: v2 never changes that ACL. Keep forensic/audit state. A new
lease is a separately reviewed operation, not an idempotent re-execution.


### F2 v2 frozen review identifiers

- Manifest `milestone-f2-v2-package.json` SHA-256:
  `954adbaec3517fae47810fda4b5e6cf112d55794c416a4f543976cb4fc43fc61`.
- Access SQL `milestone-f2-v2-development-access-candidate.sql` SHA-256:
  `6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836`.

### F2 rollback correction — versioned executor overlay (PROPOSED, NOT APPROVED)

The authorized v2 attempt rolled back before activation. The original exception
was lost twice: executeF's bare catch replaced it with SecurityExecutionError
containing only the outcome, and its CLI printed only that outcome. Historical
SQLSTATE is therefore unavailable; it must not be invented.

The concrete failure is a deterministic JavaScript `Security baseline drift`
assertion at the locked-baseline inspection. `stableEvidence` includes
`pg_get_constraintdef`, whose reference qualification depends on search_path.
V2 captured the approved fingerprint under the connection's default path, then
set `pg_catalog,pg_temp` before recomputing it inside the transaction. On the exact
confirmed target, SELECT-only comparison within one read-only transaction yielded:

- Default-path fingerprint: `08d45593f600a80a287231a347950a5deec6b4501a85918eb8f18c18f22229c5`.
- Safe-path fingerprint: `38e505f8ce0e5dc18a905aaa256c93b95b9147875eb811a9b498c0ab473c5b0e`.
- Only the constraints component differed; no catalog writes occurred.

The original execution's first fingerprint exactly matches the first value.
Existing table-lock privileges were verified SELECT-only and are sufficient;
the operator is NOSUPERUSER with BYPASSRLS, as modeled by the local fixture.
No service role receives those operator capabilities. Local PostgreSQL 18.6
reproduces reference rendering as `parent` versus `public.parent`. A regression
also runs the old executor through this path-dependent evidence and proves that
it rolls back after table locking, before access SQL or bootstrap begins.

Use the proposed `scripts/execute-f2-v3.ts` candidate after separate approval.
It sets transaction-local `pg_catalog,pg_temp` BEFORE every read-only fingerprint,
and retains that identical path for locked and precommit inspections. No constraint
is removed from evidence and no drift assertion is weakened. The existing v2 SQL,
bootstrap plan, 48 pinned sources and manifest remain byte-identical. The new
`f2-v3-executor-package.json` pins only the repaired execution/diagnostic overlay
and its tests, and chains to the exact approved v2 manifest/SQL hashes.

The new approval extends the existing v2 approval shape with `executorRevision: 3`
and `executorSha256` equal to the new overlay manifest hash. An old receipt cannot
authorize it. Capture a NEW canonical baseline using:

```powershell
npx tsx scripts/execute-f2-v3.ts --check
npx tsx scripts/execute-f2-v3.ts --reconcile
```

Read-only reconciliation uses only the dedicated ignored `.env.operator.local`;
it never loads ordinary application configuration. After a fresh bounded approval
and private inputs, the future write command is:

```powershell
npx tsx scripts/execute-f2-v3.ts --execute --approval-file .unitrally/f2-v3-approval.json --private-file .unitrally/f2-v3-private.json
```

This command was NOT run during the fix. It retains the original v2 installed
marker/package identity so the unchanged application binding can verify it. The
separate executor receipt binds the repair hash; do not relabel it as the v2
approval. After failure it closes the failed transport, opens one new read-only
connection, and emits reconciliation alongside outcome/stage/SQLSTATE/statement
index and allowlisted object/constraint/function or guard/assertion metadata.
Raw errors, SQL, parameters, URLs, hints, details, stacks and causes are never
serialized. Failed rollback or lost COMMIT acknowledgement remains UNKNOWN even
when ROLLBACK subsequently responds. No automatic write retry exists.

The unchanged SDK acceptance observer uses the connection-default rendering;
its separate acceptance receipt must capture its own fresh baseline. Do not copy
the canonical executor baseline into that observer receipt. The two renderings
do not represent different privileges, and neither may omit constraint evidence.
All existing target, FORCE-RLS, restricted role, one-hour lease, drain, TLS, TEMP,
provider, no-real-data and recovery conditions still apply. The original v2
executor remains preserved for integrity/history; do not use it for a new attempt.

Proposed v3 executor-overlay manifest SHA-256:
`49a174ac377afe71a4c4a4d839de59461c00655d89fa28cb6feb2e447dd2d34a`.
The access SQL hash remains
`6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836`.
- 48 pinned sources, including unchanged parent SQL/manifest and original
  execution-source package. No approval receipt or private executor input created.

Requested future approval is one bounded one-hour synthetic development run on the
exact target above: revised access/bootstrap through the guarded executor,
independent reconciliation, three restricted service credentials and isolated keys,
private loopback binding/local email sink, two synthetic companies/four total
synthetic subjects and acceptance records through existing workflows, followed by
real login/hierarchy/staff/dashboard/isolation/concurrency/browser acceptance.
It expressly accepts retained-TEMP resource/DoS risk; it does not authorize database
ACL/provider-role changes, Package B, additional schema migrations, real customers,
external email, commit, push or deployment. Fresh target/catalog/empty-bootstrap
preflight must match; any difference stops execution. This request is NOT approval.
