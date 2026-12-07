# Development tracker

This records implementation evidence, not changes to approved requirements or decision statuses.

| Task | Status | Evidence / remaining work |
|---|---|---|
| P1-T01 — Local application initialization and development tooling | Verified locally — 2026-10-27 | Root application initialized without nesting. Clean npm ci, format/lint/type/build checks, six production-build browser smoke tests, dev HTTP startup and four-width visual review passed. GitHub CI configured, not remotely executed. |
| P1-T02 — Neon development database tooling | Offline tooling prepared; remote verification pending | Founder replaced Supabase PostgreSQL with Neon (DL-P1-019). Docker/CLI blocker superseded. No remote target, provisioning or write authorized; see current Neon evidence below. |

## P1-T01 scope

- App Router routes, shared shell, decorative building illustration, loading/error/404 handling and keyboard skip navigation.
- Preview only: no authentication, authorization, data access, company selection, business KPIs or operational features.
- Shared server/database/validation directories document future boundaries; no speculative domain services.
- Approved SDDs, AGENTS.md and Decision Log are unchanged. No commit, push, deployment or infrastructure provisioning.

## Verification notes

- Runtime used: Node 24.15.0 / npm 11.12.1. Direct versions pinned; npm lockfile generated.
- npm installation reported zero vulnerabilities. ESLint 9.39.5 has an upstream support warning; the current Next React/import/accessibility plugins declare ESLint 9 peer ranges, so no incompatible ESLint 10 override is forced.
- The execution sandbox blocked Next.js worker creation (`spawn EPERM`); the build passed with process permission. Chromium user-cache extraction was denied; browser runtime is installed under ignored `.cache/ms-playwright` instead.
- Next.js automatic agent-instruction generation is disabled (`agentRules: false`), preserving the approved AGENTS.md.
- GitHub CI is configured but has not been run remotely. Runtime security/RLS/financial workflows are not implemented or tested by this slice.

## Verification results — 2026-10-27

| Check | Result |
|---|---|
| `npm ci --offline=false --no-fund` | PASS — reproducible lockfile install, 372 packages installed, 0 reported vulnerabilities |
| `npm run check` | PASS — format:check, zero-warning lint, generated route types + strict TypeScript, optimized production build |
| `npm test` with CI=1 and ignored project browser cache | PASS — 6 tests across desktop/mobile Chromium against production server |
| `npm run dev` + HTTP request to `/dashboard` | PASS — loopback port 3000, HTTP 200; `/` redirect also covered by browser tests |
| Responsive visual review | PASS — screenshots inspected at 375, 768, 1280 and 1440px; no horizontal page overflow; approved background/primary token values confirmed |
| `.env.example` / ignored artifacts | PASS — blank variable names only; env, build, dependencies, browsers and traces ignored |
| Approved specifications | PASS — no diff in AGENTS.md, master/phase SDDs or Decision Log |

Browser tests cover root routing, truthful disconnected state, functional links, client errors, overflow, keyboard skip-to-content and 404 return navigation. No business/security workflows are implied. Screenshots are local ignored artifacts under `.cache/visuals/`; browser runtime is under `.cache/ms-playwright/`. Remote Linux CI remains to be verified on an explicitly authorized future push.

## Created file manifest

Paths are relative to repository root `D:\unit-rally\unit-rally`; existing approved documents were not modified.

```text
.env.example
.github/workflows/ci.yml
.gitignore
.npmrc
.nvmrc
.prettierignore
.prettierrc.json
README.md
components.json
docs/02-management/DEVELOPMENT_TRACKER.md
eslint.config.mjs
next.config.ts
package-lock.json
package.json
playwright.config.ts
postcss.config.mjs
src/app/(workspace)/dashboard/page.tsx
src/app/(workspace)/error.tsx
src/app/(workspace)/layout.tsx
src/app/(workspace)/loading.tsx
src/app/globals.css
src/app/icon.svg
src/app/layout.tsx
src/app/not-found.tsx
src/app/page.tsx
src/components/layout/app-shell.tsx
src/components/layout/page-header.tsx
src/components/layout/workspace-illustration.tsx
src/components/ui/card.tsx
src/components/ui/status-badge.tsx
src/lib/db/README.md
src/lib/utils.ts
src/lib/validation/README.md
src/server/README.md
tests/README.md
tests/e2e/foundation.spec.ts
tsconfig.json
```

## Next task

Follow [Neon development setup](LOCAL_DATABASE.md): verify an explicitly authorized disposable target, then obtain separate approval for reviewed first remote schema write. No Docker repair or Supabase CLI installation. P1-T03 schema design can proceed; remote application and RLS evidence remain gated.

## Historical P1-T02 prerequisite evidence — superseded by Neon decision

- Read AGENTS.md, Master SDD, architecture, ERD, roles/permissions, Decision Log, Phase 1 SDD and this tracker; inspected the existing Next.js package/scripts and ignore rules. Approved specifications and decision statuses are unchanged.
- `git status --short`: clean before work. Existing branch `codex/p1-t01-local-foundation` retained; no branch, commit or staging operation.
- `Get-Command docker,podman,supabase,node,npm,wsl -ErrorAction SilentlyContinue`: Docker, Node/npm and WSL found; no Podman or Supabase CLI. `Test-Path node_modules/.bin/supabase.cmd`: False.
- `node --version`: v24.15.0; `npm --version`: 11.12.1. Docker client 29.5.2, context desktop-linux.
- `docker version`: FAIL — no Linux engine named pipe. Read-only retry outside sandbox reproduced the same exact error, recorded in LOCAL_DATABASE.md. No Desktop/backend process detected; Desktop executable exists.
- `wsl --status`: sandbox access denied (`Wsl/EnumerateDistros/Service/E_ACCESSDENIED`); outside sandbox PASS — docker-desktop, default version 2. No system settings changed.
- `npm view supabase version engines --json`: FAIL — ENOTCACHED under offline npm configuration; npm could not write its user-cache log. No dependency installed or version fabricated. Explicit online/project-cache metadata command documented for continuation.
- NOT RUN: CLI init/start, connectivity, migrations, seed, reset, pgTAP, reproducibility or tenant isolation. No database target was available/verified; no reset attempted.
- Changed only this tracker and added LOCAL_DATABASE.md. No application/test/config/dependency changes, business schema, customer data, credentials, remote project, link, paid infrastructure or deployment.
- Superseded: the earlier Docker/CLI continuation is withdrawn by founder DL-P1-019. Historical errors above are evidence only, not current prerequisites.

## Current P1-T02 Neon revision — 2026-10-27

Founder instruction explicitly replaces Supabase PostgreSQL with Neon and removes Docker/local Supabase. DL-P1-019 records that approval; DL-P1-020/021 keep Auth/Storage choices PROPOSED, and DL-P1-022 records the proposed signed database identity bridge. Earlier unrelated approvals are preserved. Historical Docker errors above are no longer blockers.

Implemented locally:

- Aligned AGENTS, Master, Architecture, ERD, Roles and Foundation; replaced LOCAL_DATABASE.md with Neon target-verification, migration review/rebuild and synthetic fixture guidance. No customer policy defaults invented.
- Pinned runtime dependencies: drizzle-orm 0.45.4, pg 8.23.1, server-only 0.0.1. Development: drizzle-kit 0.31.11, @types/pg 8.23.1, tsx 4.23.15. npm lockfile updated; unrelated direct dependency versions retained.
- Added unused server-only Drizzle/pg factory, strict URL parser, empty schema module, offline drizzle.config.ts, migration README/empty journal and three configuration tests. Application/dashboard, browser tests and CI workflow unchanged.
- DATABASE_URL (pooled application) and DATABASE_URL_DIRECT (direct migration) are names-only examples. No actual environment file found, loaded or printed. Connection parser requires verified TLS; URL syntax is not proof of target identity or approval.
- No db:migrate, push, reset, seed or connectivity script is exposed. No target verified, connection attempted, service started, schema applied or external infrastructure created/modified. First remote schema write still needs explicit approval; Auth bridge SQL remains review-gated.

Evidence:

- npm version metadata read with explicit online access/project cache; pinned installs completed. Runtime addition audited clean; full toolchain reports four moderate development-only findings via Drizzle Kit -> deprecated esbuild-kit -> esbuild (GHSA-67mh-4wv8-2f99). No forced downgrade/override; do not expose Drizzle Studio/esbuild development server. `npm audit --omit=dev --offline=false --cache .npm-cache --json`: zero runtime findings. Upgrade toolchain when a compatible stable fix is verified.
- `npm run test:db-config`: three offline parser/error-redaction tests passed outside sandbox; initial sandbox run failed `spawn EPERM`.
- `npm run db:generate`: zero tables, no SQL changes; only empty journal generated. `npm run db:check`: passed. Neither command connects; Drizzle config deliberately omits credentials. Initial sandbox CLI load failed `spawn EPERM`; rerun with process permission passed.
- Initial combined application check identified generated-journal formatting and an overly broad ProcessEnv type in parser tests; fixed locally. Final verification results recorded below.

Remaining: founder/operator identifies or authorizes a dedicated disposable development Neon target (synthetic data only), supplies credentials privately and confirms environment/role identity; later explicitly approves exact first remote schema write. Choose Auth provider before Auth implementation; review DB signed-context verifier/key provisioning/rotation and actual Neon extension support before protected queries. Storage choice stays gated to later attachments. No P1-T03 runtime/RLS/rebuild pass is claimed. No commit, push, branch change or deployment.

Final Neon revision validation:

| Check | Result |
| --- | --- |
| npm run check | PASS — formatting, zero-warning lint, strict types, production build |
| npm run test:db-config | PASS — 3 offline tests |
| npm run db:generate / npm run db:check | PASS — zero tables/no SQL; empty migration journal only |
| CI=1 with project browser cache, npm test | PASS — existing 6 desktop/mobile production smoke tests |
| npm audit --omit=dev | PASS — zero runtime findings; 4 moderate dev-tool findings retained above |
| Connectivity / migrations / rebuild / RLS | NOT RUN — no verified authorized Neon target or first-write approval |

Credential-pattern scan passed. Git diff review confirms no changes to application
routes/components, existing browser tests or CI. Line endings normalized on touched
text files after npm generation; no application behavior change. Git whitespace
check passed. All changes remain uncommitted and unstaged.

## P1-T02B — read-only Neon verification attempt (2026-10-27)

**Status: BLOCKED — local connection configuration missing.** Read AGENTS,
Decision Log, Architecture, ERD, Foundation and LOCAL_DATABASE. Preserved all
pre-existing P1-T02 changes; this task changes only this tracker.

| Verification | Evidence / result |
| --- | --- |
| DATABASE_URL | Not configured in Node process environment or Windows User/Machine environment; values never printed |
| DATABASE_URL_DIRECT | Not configured in Node process environment or Windows User/Machine environment; values never printed |
| Repository environment files | Only .env.example found; no .env.local. `.env.local` is Git-ignored |
| Neon project/branch/database identity | UNKNOWN — no URLs or user-supplied non-secret target identity; no dedicated-development-target confirmation inferred |
| Pooled/direct identity comparison | NOT RUN — configuration missing; cannot establish same endpoint/database |
| SELECT current_database(), current_user, current_setting('server_version'); SELECT 1 | NOT RUN for either connection — no configured target |
| Existing remote tables/schema | UNKNOWN, not inspected. Local empty schema/journal is not evidence the remote database is empty |
| Migration tooling | drizzle.config.ts is offline generation/check only and has no dbCredentials; package scripts expose no apply/push/reset. URL parser distinguishes pooled DATABASE_URL from unpooled DATABASE_URL_DIRECT; future approved migration runner must explicitly use direct URL, not runtime fallback |
| npm run check | PASS — formatting, zero-warning lint, strict typecheck and production build |
| npm run test:db-config | PASS — 3 offline configuration tests |
| npm run db:check | PASS — local migration metadata check; no network or SQL execution |
| CI=1 + project PLAYWRIGHT_BROWSERS_PATH, npm test | PASS — 6 existing desktop/mobile tests against production build |

No raw URLs, passwords or driver errors were exposed. No connection, migrations,
reset, seed, table creation, schema change, Auth enablement, deployment, push or
commit occurred. No write confirmation was requested because no write is in scope.

Required continuation: configure both URLs privately on this machine, then provide
non-secret Neon project name/ID, development branch name/ID and database name and
confirm they identify a dedicated disposable development target. Do not send
credentials in chat. This confirmation is pending; it is not schema-write approval.
Run read-only queries and catalog inspection only after configuration is available.
Before any future write, present the observed target for explicit user confirmation
and obtain separate approval for the exact first schema write. Migration execution
and P1-T03 database acceptance remain blocked; no remote emptiness/RLS claim made.

## P1-T03A — local Building Management UI (2026-10-27)

Scope authorized by latest founder instruction: defer Neon connection and continue
with explicitly demo-only in-memory UI. This does not approve pending architecture
or business-policy decisions. Prior P1-T02 changes remain intact and uncommitted.

Implemented:

- `/buildings` search/layout-filter/card list; `/buildings/new`; building detail
  `/buildings/[id]`; `/buildings/[id]/edit`; Blocks/Floors/Units section routes.
- Add/edit block, floor and unit dialogs with shared typed controls, labels,
  field/submission errors, review/confirm actions, cancel/keyboard-native dialogs,
  loading fallback, empty/no-match states and reset confirmation.
- Optional real blocks, floors directly in buildings or same-building blocks,
  mandatory unit floor, and building-wide normalized unit-number uniqueness on
  create/edit across blocks/floors. Block and floor-label scopes follow the ERD.
- Synthetic fictional examples in Karachi, Islamabad and Lahore, explicitly marked
  demo. No residents, financial data, ownership or later-phase features.
- Pure typed BuildingRepository interface + isolated in-memory implementation in
  src/lib/demo/buildings.ts; provider holds per-workspace browser memory. Snapshots
  are cloned. No global server-state sharing, database imports, environment reads,
  localStorage or production authorization. Refresh/reset discards demo edits.
- Zod 4.6.7 promoted from an already resolved transitive version to a pinned direct
  dependency. Prototype labels are required for identification; optional location
  text only. No pending address/type/area/catalog policy invented. SQL normalization
  parity remains gated, not claimed from JavaScript lowercasing.
- Demo navigation in shared shell, with separate main/demo landmarks and correct
  active links. Existing dashboard route/content and foundation tests unchanged.

Changed/added areas: src/app/(workspace)/buildings (layout, catch-all page, loading),
src/components/buildings (provider and workspace/forms), reusable
src/components/ui/demo-controls.tsx, src/components/layout/app-shell.tsx,
src/lib/demo/buildings.ts, tests/demo/buildings.test.ts,
tests/e2e/buildings.spec.ts, package.json/lockfile, README and this tracker.
No approved specification/Decision Log edits in this task. No database migration,
credentials, Docker/Supabase setup, auth, RLS, server CRUD, commit, push or deployment.

Remaining integration: reviewed Neon schema/constraints and approved disposable
write target, Auth/verified identity/RLS decisions, server-only repository/API
adapter, transactions/audit/concurrency tests, approved field catalogs and
production validation. The synchronous demo adapter is UI test scaffolding; a
remote adapter must use authorized server calls/async loading/error handling,
never a client-side database connection. No persistence or security completion is
implied. Lifecycle archive/restore and full end-to-end Phase 1 acceptance deferred.

Manual check: `npm run dev`, open `/buildings`, search/filter, add a demo building,
create a blockless floor then a unit, exercise real-block floor forms, try a
case/space-equivalent duplicate unit on another floor, cancel/confirm reset, and
refresh to confirm edits disappear. A newly created record's direct URL after a
refresh shows a demo-not-found recovery link.

P1-T03A verification evidence:

| Check | Result |
| --- | --- |
| npm run test:demo | PASS — 3 repository suites: normalized create/edit uniqueness, mandatory/same-building parents, cloned snapshots/session isolation/reset |
| npm run check | PASS — format, zero-warning ESLint, strict typecheck and optimized production build with no database environment |
| npm run test:db-config | PASS — existing 3 offline parser tests retained |
| CI=1 + ignored project browser cache, npm test -- --retries=0 | PASS — 12 desktop/mobile tests: all 6 foundation tests plus 6 building workflow scenarios |
| Responsive review | Captured list, unit section and building form at 375/768/1280/1440px; no page overflow/client errors; representative screenshots visually inspected; final navigation captures checked separately |

Browser coverage includes building add/edit, required-label errors, floor-before-unit
gating, blockless floor/unit creation, real block create/edit, floor/unit edit,
normalized duplicate rejection across floors, filters/no-match, reset cancel/confirm
and refresh discarding new records. Initial browser runs exposed accessible tab
label casing and confirm-button reuse causing a second submit on rejection; both
fixed. Final validation assertion scopes the dialog alert rather than the separate
Next route announcer. Screenshots/traces are ignored under .cache/test-results.

No remaining task-introduced check failure. Existing Drizzle dev-tool audit findings
remain as recorded in P1-T02. No runtime data/security/Neon completion is claimed.

## Environment configuration setup — 2026-10-28

Founder authorized local configuration tooling and a verified checkpoint push to
existing GitHub main. No database connection or migration performed.

- `.env.example`: labeled empty DATABASE_URL (pooled) and DATABASE_URL_DIRECT
  (direct) placeholders; future Auth/storage/APIs marked NOT IMPLEMENTED, no
  invented provider variables. Demos require no credentials.
- `npm run env:setup`: exclusive copy to ignored `.env.local`; preserves existing
  files byte-for-byte. Created a blank file and reran setup to verify preservation.
  No credential values logged, committed or uploaded.
- `npm run env:check`: optional local-file/process validation only, no driver or
  network imports. Actionable missing/malformed errors; pooled/direct shape,
  verified TLS and duplicate sslmode/options checks. Next.js server factory already
  reads DATABASE_URL lazily; demo routes never call it. Migration config remains
  offline without an apply runner. README documents exact private paste locations.
- Existing untracked `.unitrally/` is a Python virtual environment, preserved and
  added to Git/Prettier/ESLint ignores. Env/build/cache exclusions retained.
  No dependencies installed or business/UI logic modified.
- Initial formatting check detected Windows-checkout CRLFs; existing formatter
  normalized line endings without unrelated content changes. A sandbox env-check
  launch failed `spawn EPERM`; outside-sandbox verification correctly reported both
  empty placeholders without printing values or connecting.

| Check | Result |
| --- | --- |
| npm run check | PASS — format, zero-warning lint, strict types, production build with blank .env.local |
| npm run test:db-config | PASS — 4 tests including exclusive creation/non-overwrite and error redaction |
| npm run test:demo | PASS — 3 existing repository tests |
| CI=1 + ignored browser cache, npm test -- --retries=0 | PASS — 12 existing desktop/mobile browser tests |
| npm run env:setup twice | PASS — created once, preserved on second call |
| npm run env:check with empty placeholders | Expected exit 1 with actionable missing-variable errors; no values logged |

Actual Neon values remain a private founder configuration step. Target verification,
Auth/RLS review and first schema-write approval remain separate existing gates.

## P1-T02C — Neon read-only verification (2026-10-28)

**Status: both connections verified; schema writes NOT READY / NOT AUTHORIZED.**
Read project instructions, architecture, ERD, Decision Log and database guide.
Working tree was clean before this verification; only this tracker is modified.

Environment:

- `.env.local` exists, is Git-ignored and is not tracked. Both variables are
  populated with parseable PostgreSQL URLs, expected Neon pooled/direct host shapes,
  matching canonical endpoint and database paths. No secrets or URL values logged.
- `npm run env:check`: FAIL for both URLs under the existing strict application
  validator. Copied options are sslmode=require plus channel_binding=require;
  current validator requires only sslmode=verify-full. No environment/configuration
  file was changed and no validation rule relaxed.
- For verification sessions only, parsed credentials were passed privately to pg
  Client with explicit TLS rejectUnauthorized + hostname verification and channel
  binding enabled, rather than allowing URL options to override certificate checks.
  Both TLS streams reported authorized. This proves these verification sessions,
  not compatibility of the unchanged URLs with the application factory.

Non-secret observed identity (both connections):

| Field | PostgreSQL / connection result |
| --- | --- |
| Project ID | damp-sun-42828904 |
| Branch ID | br-solitary-dawn-b400xlnv |
| Database | neondb |
| Endpoint ID, pooled suffix removed | ep-lucky-dream-b4gilm95 |
| Current role | neondb_owner |
| PostgreSQL server_version | 18.6 (fd34222) |
| DATABASE_URL / DATABASE_URL_DIRECT | Both connected; SELECT 1 returned 1 |
| Transaction mode | BEGIN READ ONLY; transaction_read_only=on; ROLLBACK |
| User schemas | public |
| User tables, partitioned tables, foreign tables, views/materialized views | None found via pg_catalog (excluding system schemas) |

Queries included SELECT current_database(), current_user,
current_setting('server_version'), SELECT 1, read-only neon.project_id/branch_id
settings, pg_namespace/pg_class metadata, and current role/database ownership flags.
No customer rows queried, no migration generated/applied, no schema/data/role write.
Both reported matching project/branch/database, not merely matching database names.
Project/branch names and dedicated/disposable development purpose are not inferred
from IDs. Explicit founder target confirmation requested and still pending at this
record; it is not approval for any schema write.

Security/migration readiness:

- Both URLs use the same database owner role: superuser=false, bypass_rls=true,
  create_role=true, create_database=true, database_owner=true. DATABASE_URL is NOT
  suitable for ordinary protected application queries under Architecture section 4.
  A separate restricted non-owner NOBYPASSRLS runtime identity and least-privilege
  grants must be reviewed/provisioned only under separate write authorization.
- Drizzle ORM 0.45.4, Kit 0.31.11, pg 8.23.1 present. drizzle.config.ts is deliberately
  offline (no dbCredentials). Empty schema export and journal entries=[]; no SQL
  migration files. No apply runner exists, so direct-connection use for actual
  migration execution is a requirement, not implemented/verified behavior. Future
  approved runner must exclusively use DATABASE_URL_DIRECT, with no pooled fallback.
- All Phase 1 logical tables remain absent: companies, profiles/external identity
  mapping, company_memberships, roles, permissions, role_permissions,
  membership_roles, properties, blocks, floors, units, delegation_authorities,
  delegation_allowed_roles/permissions, invitations/invitation_grants,
  provisioning_requests and audit_events; derived property_access view also absent.
- DL-P1-020 Auth provider and DL-P1-022 signed DB identity verifier remain PROPOSED,
  not approved/implemented. Key handling, role separation, FORCE RLS, scoped current
  membership/permission checks, audit and negative isolation tests still required.
  Detailed actual staff defaults/delegation ceilings and dependent business form
  catalogs remain pending. No authenticated RLS behavior has been demonstrated.

| Application check | Result |
| --- | --- |
| npm run check | PASS — formatting, zero-warning lint, strict TypeScript and production build |
| npm run test:db-config | PASS — 4 offline environment/setup tests |
| npm run test:demo | PASS — 3 mock repository tests |
| npm run db:check | PASS — offline metadata check only, no migration generation |
| CI=1 + project browser cache, npm test -- --retries=0 | PASS — 12 desktop/mobile browser tests |

Remaining: founder confirms exact target purpose/identity; resolve copied-URL versus
strict-validator options without weakening TLS; obtain separate approval for the
first reviewed remote schema/role write; finalize/review Auth and DB context design.
Ready for Phase 1 schema design/review only, not schema execution. No Docker,
Supabase, reset, deployment, commit or push performed. Private values unchanged.

## P1-T02D — secure Neon database preparation (2026-10-28)

Founder confirmed project damp-sun-42828904, branch br-solitary-dawn-b400xlnv,
database neondb for disposable development/testing. This resolves P1-T02C's target
confirmation only, NOT role/schema writes. Preserved the existing uncommitted
P1-T02C tracker evidence. Approved AGENTS/master/phase/Decision Log unchanged.

Implemented local-only changes:

- URL validation now accepts postgres/postgresql, sslmode=require/verify-full and
  optional channel_binding=require/prefer, rejects missing/malformed/unsafe,
  duplicate and unreviewed override parameters. TLS policy remains certificate AND
  hostname verification even for require input; credentials passed as explicit pg
  fields, never as a URL that might override TLS. Private .env.local unchanged.
- Server-only runtime factory accepts only dedicated unitrally_runtime, no owner or
  direct/admin fallback. pg Pool verify checks verified TLS/PLUS requirement then
  catalog-only role flags/ownership/membership/effective CREATE/TEMP privileges
  before handing out a new connection. New preflight code is NOT live-DB tested;
  the current owner URLs deliberately cannot create the runtime factory.
- Required channel binding uses pinned pg authentication-event/selection behavior;
  tested PLUS preference and explicit no-PLUS denial guard. Re-review for pg
  upgrades; default driver enableChannelBinding alone is opportunistic. No actual
  pool, handshake or remote query was invoked by this task.
- Prepared docs/02-management/security/restricted-runtime-role.sql, outside all
  migration paths, with guarded target/empty-state checks, restricted role options,
  minimal CONNECT/USAGE, PUBLIC/default-privilege hardening and no data grants or
  passwords. Static SQL/security review only; no SQL parser/server execution,
  role creation, schema/table alteration or idempotence runtime test claimed.
- LOCAL_DATABASE.md contains primary-source Auth comparison and PROPOSED
  self-managed Better Auth recommendation; no provider approved/installed. Neon
  managed docs currently leave restricted public signup unsupported/coming, while
  managed organization invitations are documented. Library org roles do not
  implement UnitRally property delegation. Fresh sessions and current DB grants
  remain mandatory with either provider.
- Proposed concrete HMAC-signed context bound to server-verified session,
  db/backend/full transaction ID/nonce, verified in protected SQL helpers, with
  live session/grant checks, role separation, atomic audit, revocation locking and
  SEC-01–15 positive/negative acceptance scenarios. Bridge/keys/Auth remain
  unimplemented and require approval + migration/extension/security review.
- README and empty .env.example comments aligned with accepted options; no new
  dependencies, Auth variables, business modules or UI behavior changes.

Evidence:

- npm run env:check: PASS for both current private values, syntax only; no values
  printed and no database connection. Input require/channel_binding options now
  accepted without editing the private file.
- npm run check: PASS — format, zero-warning lint, strict types, production build.
  Early local type errors in test certificate shape/client narrowing were corrected.
- npm run test:db-config: PASS — 9 offline regression tests including URL options,
  verified TLS options/hostname mismatch, binding requirement, role drift, no
  elevated fallback, pg 8.23.1 mechanism contract and setup non-overwrite.
- npm run test:demo: PASS — 3 repository tests. Browser suite: PASS — 12 existing
  desktop/mobile scenarios, no runtime database access or credentials required.
- Later final role-ownership preflight refinement was rechecked as recorded below.

Remaining: exact SQL/write authorization, private runtime credential provisioning,
real handshake/role/security integration tests, Auth choice and operator/session/
key custody policies, reviewed first schema/RLS/audit migration. No remote SQL,
migrations, resets/seeds, deployment, Git commit or push executed. Prepared SQL is
reviewable material only; do not run it without separate explicit approval.

Final P1-T02D refinement verification: npm run check, all 9 offline database tests
and npm run env:check passed again after adding routine ownership and database
CREATE/TEMP/replication checks. Earlier complete browser suite passed all 12; demo
repository suite passed all 3. Git whitespace and credential-pattern scans passed.
Drizzle journal remains entries=[]; approved decisions/specifications and dashboard/
demo UI files unchanged. No remote connection was attempted in P1-T02D. No commit
or push. Runtime/password provisioning and SQL idempotence remain unverified until
separately authorized isolated database tests.

## P1-T02E — final security review and execution plan (2026-10-28)

**Status: REVIEW COMPLETE; EXECUTION BLOCKED — corrections and approval required.**
Confirmed target remains project damp-sun-42828904, branch
br-solitary-dawn-b400xlnv, database neondb. Target confirmation does not authorize
role creation, ACL changes, migrations or recovery writes.

Reviewed AGENTS, Master/architecture/ERD/roles/design/Phase 1 specifications,
Decision Log, local database guide, tracker, candidate role SQL, runtime connection
and environment/role guards, offline Drizzle configuration and empty journal.
Checked PostgreSQL 18, Neon and Better Auth primary documentation. Approved SDDs
and decision statuses are unchanged; all previous uncommitted P1-T02D work preserved.

Findings (details and acceptance checks in LOCAL_DATABASE.md, section
“P1-T02E — final security review and execution plan”):

- SQL verdict NEEDS CORRECTIONS: schema-local runtime revokes do not remove global
  default grants; schema-specific PUBLIC defaults also require inspection.
- Runtime role guard accepts an empty object; require exact complete validated row.
  Pool verify runs only on new connections, so no permanent privilege guarantee
  exists for reused connections or administrator-induced role drift.
- Expand expected-empty/ownership/role membership inventories, fix catalog schema
  matching/search-path hardening, review branch-wide role and PUBLIC ACL effects.
  Idempotence is conditional on the empty bootstrap state, not later schema state.
- TLS intent is strict; PLUS-offered detection still requires real pinned-driver
  handshake evidence. No live restricted-role, privilege or idempotence test exists.
- Recommend self-managed Better Auth, not approved/installed. Documented invite-only
  verified-recipient flow, fresh sessions, separate Auth identity and live property
  permission checks. Managed invitations alone do not settle the public signup gate.
- Signed DB identity bridge remains a proposal: protect keys/helpers, bind to one
  backend/transaction, prove safe cryptographic verification and live-session
  projection, and test a precise lock-based revocation ordering. READ COMMITTED
  alone is not a concurrency or immediate-revocation guarantee.

Prepared operator checklist/recovery plan: exact revised SQL/hash approval → fresh
read-only target/catalog/ACL preflight → separately approved guarded NOLOGIN role
only → independent read-only verification → separately approved privilege hardening
→ private credential/LOGIN activation and runtime verification → separately approved
schema/RLS/audit migration. Stop on every unexpected state; rollback before commit,
reconcile unknown commit outcomes read-only, and never restore broad PUBLIC access
or perform unapproved destructive cleanup. Inactive-role creation does not require
choosing Auth first; dependent Auth/RLS integration remains gated.

P1-T02E changes only LOCAL_DATABASE.md and this tracker. No source/SQL edits,
dependencies, credential reads/output, remote connections, SQL execution, migration
generation/application, role creation, resets/seeds, Git commit/push or deployment.
Current connection evidence remains historical P1-T02C evidence, not reverified here.
Documentation formatting and whitespace results are recorded below after validation.
Application checks from P1-T02D remain historical; no application changes in this
review warrant a full build/browser rerun. Database security acceptance remains
unexecuted and must not be reported as passing.

Validation: targeted `npx --no-install prettier --check` for both changed documents
PASS; `git diff --check` PASS (only Git's existing LF/CRLF conversion warnings).
No database or application tests were rerun in this documentation-only review.

Next task: correct/review the offline role SQL and runtime guards (E01–E07), then
present the exact minimal first-write artifact and recovery scope for founder
approval. Do not execute the current candidate or start business schema delivery.

## P1-T02F — database security blockers corrected offline (2026-10-28)

**Status: prepared for final first-write review; NOTHING EXECUTED ON NEON.**

Changed only security preparation SQL, database adapter/security validator/tests,
LOCAL_DATABASE.md and this tracker. Prior unrelated dirty files are preserved.
No approved requirements or decision statuses changed; no dependencies added.

- Split first NOLOGIN role creation, separate second-stage ACL/default hardening,
  and independent read-only inventory into three review artifacts under security/.
  Role repeat requires exact safe attributes, no ownership/dependencies/settings,
  no outgoing membership and only expected creator ADMIN-only incoming membership.
  Fixed search path/catalog qualification and expanded empty-object checks.
- Hardening removes global AND public-schema defaults from PUBLIC/runtime, covers
  PostgreSQL 18 object categories, rejects unreviewed creators/schemas and residual
  grants, asserts effective CREATE/TEMP denial; no automatic data/sequence grants.
- Strict runtime evidence rejects absent/partial/duplicate/extra/malformed rows,
  elevated capabilities and session/current-user mismatch. Checks shared ownership
  dependencies and effective PUBLIC privileges. Rechecks each pool checkout in a
  fixed read-only transaction; rolls back/destroys failed clients without exposing
  driver details. No raw pool/Drizzle/business query API before identity/RLS review.
- Actual selected SASL mechanism captured instead of server offers. Pinned real pg
  authentication-path contract tested offline; TLS certificate/hostname policy
  preserved. Runtime pooled username guard/direct credential separation unchanged.
- Updated operator order, conditional repeatability, exact-baseline recovery and
  remaining live verification gates in LOCAL_DATABASE.md P1-T02F. Initial NOLOGIN
  placeholder retains PUBLIC defaults until separately approved stage two.

Validation evidence:

- Formatting, zero-warning ESLint and strict TypeScript: PASS via npm run check.
- Production build: PASS via npm run build with local worker spawning allowed.
  Initial sandbox build compiled then failed with exact error `spawn EPERM`;
  rerun outside the sandbox completed all production routes.
- npm run test:db-config: PASS, 12 offline tests. Initial sandbox workers failed
  with `Error: spawn EPERM`; authorized local-worker rerun passed.
- npm run test:demo: PASS, all 3 synthetic repository tests.
- Browser tests: ATTEMPTED / BLOCKED, 12 scenarios (and CI retries) failed before
  browser launch, not application assertions. Exact tooling error:
  `browserType.launch: Executable doesn't exist at C:\Users\ali\AppData\Local\ms-playwright\chromium_headless_shell-1248\chrome-headless-shell-win64\chrome-headless-shell.exe`.
  No browser/dependency installation performed. Rerun existing suite when the
  matching Playwright browser is available; no UI changes were made.
- PostgreSQL 18 syntax/catalog/default-ACL review against official documentation
  completed. SQL artifact boundary checks pass; no native SQL parser/server test,
  live role creation, repeatability, ACL or rollback verification is claimed.
- Drizzle config still offline/credential-free and migration journal entries=[].
  No private environment contents loaded/output, no remote connection/write,
  migrations, resets/seeds, Auth, Git commit/push or deployment.

Remaining: independent exact-file review and founder first-write approval, fresh
read-only target/control-plane/catalog/consumer preflight, authorized live SQL
verification, separate ACL/credential activation approval, browser tooling repair,
Auth/identity/RLS and integration acceptance gates. Require exclusive operator
change window; concurrent privileged administrators can invalidate catalog evidence.

Readiness: READY FOR FINAL REVIEW of initial restricted NOLOGIN creation, conditional
on matching fresh preflight and explicit approval. Not permission to execute or a
live-security PASS. Do not bundle ACL hardening, login activation or migrations.

Final whole-repository Prettier check, git diff --check and separate untracked SQL
trailing-whitespace scan: PASS (Git reports existing LF/CRLF conversion warnings).
First-write candidate SHA-256 at review time:
`C687A12F4ECF498AC8E7D3AF5CE42BAD0A3C147202A9968410D28013CEB10C95`.
Recompute after any edit/line-ending conversion before seeking execution approval.

## P1-T02G — fresh read-only Neon preflight and first-write approval package (2026-10-28)

**Scope: verification only. No execution approval inferred.** Read all three
security SQL artifacts and current adapter/environment guards, instructions and
P1-T02E/F security guidance. Existing dirty project work preserved. This task
changes only this tracker; browser installation changes the local tool cache only.

### Fresh direct-connection evidence

Used DATABASE_URL_DIRECT through the explicit-field pg adapter with certificate
and hostname verification; connection URLs/passwords never printed. Set startup
default_transaction_read_only=on and used READ ONLY transactions. Actual selected
authentication mechanism SCRAM-SHA-256-PLUS; verified TLS PASS. Private environment
file remains Git-ignored. Both read-only preflight sessions completed successfully.

| Check | Observed result |
| --- | --- |
| Project / branch / database | damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb |
| PostgreSQL | 18.6 (fd34222) |
| CURRENT_USER / SESSION_USER | neondb_owner / neondb_owner |
| Transaction mode / SELECT 1 | read_only=on / connected=1 |
| Operator flags | LOGIN, INHERIT, CREATEROLE, CREATEDB, REPLICATION, BYPASSRLS true; SUPERUSER false |
| Effective operator privileges | CONNECT/database CREATE/TEMP/public USAGE/public CREATE true |
| Operator membership | neon_superuser, ADMIN false, INHERIT true, SET true |
| Other managed memberships | neon_service -> neon_superuser; managed monitor/read/write/maintenance/subscription roles inventoried; no UnitRally runtime grants |
| Runtime name | unitrally_runtime absent; no case-insensitive unitrally name conflicts |
| Runtime dependencies | None; role absent |
| Exact first script empty-state predicate | unexpected_objects=false, evaluated as SELECT; no DO/CREATE executed |
| User relations / routines / types / operators and other guarded objects | None detected by exact guard; user relation inventory empty |
| Extension | Only plpgsql 1.0 in pg_catalog |
| Schemas / ownership | public owned by pg_database_owner; catalog/toast/information_schema owned by cloud_admin; no neondb_owner schema |
| Shared ownership evidence | neondb_owner owns neondb; no application object ownership |
| Role/database-specific settings | No pg_db_role_setting rows |
| Initial search_path | "$user", public |
| Guard-local search_path | pg_catalog, pg_temp, confirmed after SET LOCAL |
| createrole_self_grant | Empty; consistent with ADMIN-only automatic creator membership |

Independent runtime-role-verification.sql executed successfully in read-only mode
(17 statement results); no role creation or hardening file was executed. Catalog
queries were accessible without denied-query shortcuts. Settings were inspected
without printing arbitrary setting values. Identity GUCs matched the founder's
confirmed identifiers; no new independent Neon control-plane/API inspection was
performed. A privileged malicious operator remains outside this trust boundary.

Non-secret ACL baseline:

- neondb: PUBLIC CONNECT/TEMP; neondb_owner and neon_superuser CONNECT/CREATE/TEMP.
- public schema: PUBLIC USAGE; pg_database_owner USAGE/CREATE. PUBLIC has no CREATE.
- pg_catalog/information_schema: cloud_admin USAGE/CREATE, PUBLIC USAGE; pg_toast
  cloud_admin USAGE/CREATE only. System catalog defaults are not hardened here.
- Other databases: postgres/template0/template1 owned by cloud_admin; inventoried,
  no changes proposed. Snapshot saw four cloud_admin sessions in postgres and no
  other neondb sessions; this is not proof against subsequent operator activity.

### Mismatch identified — later hardening remains blocked

Actual pg_default_acl contains cloud_admin-created, public-schema default grants
to neon_superuser WITH GRANT OPTION: tables DELETE/INSERT/MAINTAIN/SELECT/TRUNCATE/
UPDATE and sequences SELECT/UPDATE/USAGE. No runtime role exists and none of these
grants targets it. No neondb_owner/global default ACL entries were observed; implicit
PostgreSQL defaults still apply when explicit entries are absent.

The second-stage runtime-role-hardening.sql allows only neondb_owner-created
defaults. Its unexpected_creator_or_schema predicate evaluates TRUE on this Neon
baseline and would deliberately abort. Do not execute it, delete provider defaults
or weaken its guard automatically. Separate review must distinguish these managed
defaults from application-creator defaults and preserve provider privileges.
This mismatch does NOT affect first-stage NOLOGIN creation: that file does not
inspect/change default ACLs and its exact empty-state guard passes. No security SQL
or approved specification was modified to hide this mismatch.

### Exact proposed operation and execution checklist — NOT APPROVED

Only candidate: docs/02-management/security/restricted-runtime-role.sql.
SHA-256 unchanged:
`C687A12F4ECF498AC8E7D3AF5CE42BAD0A3C147202A9968410D28013CEB10C95`.

Its sole intentional persistent SQL operation is:

```sql
CREATE ROLE unitrally_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
```

The exact full file additionally contains BEGIN, trusted transaction-local search
path/timeouts, the target/operator/version and empty-state guards, complete role
postconditions and COMMIT. It creates no function/table/schema, grants no database
or object ACL, changes no default ACL, sets no usable password and enables no login.
PostgreSQL also automatically grants the creator neondb_owner membership in the new
role with ADMIN true / SET false / INHERIT false. This is an expected role-membership
catalog effect, not runtime membership in neon_superuser or the operator role.
Verified against PostgreSQL 18 role-attribute documentation; no creation test run.

Before any later execution:

- [ ] Obtain explicit founder authorization for THIS full file/hash, exact confirmed
  target, neondb_owner operator and first NOLOGIN operation only. No approval here.
- [ ] Use an exclusive operator change window; repeat read-only preflight and hash
  immediately before execution. Stop on new objects, conflicting role, changed
  target/privileges/membership/settings or missing evidence. Do not assume this
  snapshot remains valid indefinitely or that target confirmation authorizes writes.
- [ ] Ensure runner stops on first SQL error, never continues to another artifact,
  and issues ROLLBACK/closes on failure. Execute only the reviewed full creation
  file, never the displayed CREATE fragment alone, hardening or migration files.
- [ ] Before COMMIT, file guards require exact inactive role attributes, no outgoing
  memberships/role settings/ownership/ACL dependencies and only expected incoming
  ADMIN membership. Any mismatch raises an exception and aborts the transaction.
- [ ] Independently reconnect read-only after commit, rerun verification artifact;
  confirm exactly the new inactive role/expected ADMIN grant, no ownership or other
  grants, no application objects, and unchanged schema/database/default ACL baseline.
- [ ] Record outcome without credentials. Stop before ACL hardening, passwords,
  LOGIN activation or any migration; all require separate review and authorization.

Failure/retry: rollback before commit; no retries after errors without fresh
read-only reconciliation. Commit timeout/disconnect means UNKNOWN, not failure.
Reconnect read-only to determine outcome. Retry only when the founder-approved
scope permits adoption of the observed exact matching inactive state and all guards
still pass. Existing unexpected role state is never repaired. After stage-two ACL
grants, stage-one dependency guards intentionally fail. Leave a committed role
NOLOGIN while investigating; removal is a separately approved, dependency-checked
single-role DROP without CASCADE, never DROP OWNED/reset/provider changes. No
recovery write or role-drop permission is granted by this checklist.

### Local validation

- Installed pinned Playwright Chromium v1248/headless shell and required tool-cache
  helpers using npx --no-install playwright install chromium. No package/lockfile
  changes or application business logic edits.
- npm run check: PASS (formatting, zero-warning ESLint, strict TypeScript, production
  build including all existing routes).
- npm run test:db-config: PASS, 12 offline tests.
- npm run test:demo: PASS, 3 synthetic repository tests.
- Browser and final whitespace results recorded below once completed.

Remaining gates: explicit first-write approval and immediately refreshed preflight;
separate correction/review of second-stage Neon-managed default-ACL handling;
post-creation verification; separate credential activation, Auth/RLS and schema
approval. No application database access is enabled. No database writes, migrations,
seeds/resets, authentication changes, Git commit/push or deployment performed.

Final browser result: PASS, all 12 desktop/mobile cases, production server,
58.0 seconds, no retries required. The P1-T02F missing-browser blocker is resolved.
**Verdict: READY FOR EXPLICIT EXECUTION APPROVAL — first NOLOGIN role operation
only.** This records readiness to request approval, not approval or execution.
Final tracker formatting and git diff --check: PASS; only existing LF/CRLF
conversion warnings. Candidate SHA-256 remains unchanged; package-lock unchanged.

## First authorized Neon write — restricted NOLOGIN role (2026-10-28)

**Outcome: COMMITTED; independent read-only verification PASS.** Completed at
2026-10-28T11:22:03.888Z. Approval evidence: founder's explicit chat instruction
“First Neon Database Write: Restricted NOLOGIN Role”, authorizing only the previously
reviewed guarded restricted-runtime-role.sql on the confirmed development target.
This approval does not extend to hardening, credentials, schema or Auth work.

Read the entire file and verified its exact P1-T02G SHA-256, unchanged:
`C687A12F4ECF498AC8E7D3AF5CE42BAD0A3C147202A9968410D28013CEB10C95`.
Rechecked bytes immediately before execution. No SQL file was edited or substituted.

Fresh read-only preflight PASS on project damp-sun-42828904, branch
br-solitary-dawn-b400xlnv, database neondb, PostgreSQL 18.6 (fd34222), CURRENT_USER
and SESSION_USER neondb_owner. Certificate/hostname verification and required SCRAM
channel binding enforced. Runtime role and name conflicts absent. Exact empty-object
predicate, all reviewed database/schema ACLs, default grants, managed memberships,
operator flags, ownership, extensions, role settings, search path and creator settings
matched P1-T02G. No other neondb sessions were observed. The known cloud_admin
default grants were unchanged and were NOT treated as first-stage approval to
modify provider privileges. Any mismatch would have stopped execution before write.

Executed only the exact reviewed file through the direct connection with its own
transaction boundary: BEGIN → three SET LOCAL statements → guarded DO → COMMIT.
Server returned COMMIT; no automatic retry, additional SQL write, grants, credential
activation or hardening was attempted. The authorized role operation was:

```sql
CREATE ROLE unitrally_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD NULL;
```

Closed the execution connection, opened an independent connection with startup
default_transaction_read_only=on, and verified in a READ ONLY transaction:

- Exact target/operator identity unchanged; exactly one unitrally_runtime role.
- rolcanlogin=false and rolbypassrls=false; superuser, inheritance, replication,
  CREATEDB and CREATEROLE flags all false. Connection limit -1, valid-until null.
- Only expected incoming membership: unitrally_runtime granted to neondb_owner
  with ADMIN=true, INHERIT=false, SET=false. No outgoing runtime memberships.
- No runtime shared dependencies/ownership, role-specific settings or explicit
  application privileges. No login credential provisioning occurred.
- Database/schema ownership and ACLs, all default ACLs, extension inventory and
  guarded empty-object state exactly match the captured pre-write baseline.
  No application tables, schema objects, migrations or other grants were created.

Remaining security blockers: second-stage hardening must first be corrected/reviewed
for Neon-managed cloud_admin defaults and separately authorized. The new NOLOGIN
role still receives ordinary PUBLIC defaults in principle; it is NOT ready for
application use and must not be granted to other roles. Login/password activation,
Auth/identity bridge, RLS/audit schema and migrations remain separate review and
approval gates. Existing runtime factory continues to reject elevated credentials.

No secrets/URLs printed or environment values changed. No reset, authentication,
Git commit/push or deployment. This task modifies only this tracker locally;
historical candidate comments/approval records remain unchanged for traceability.

## P1-T02H — Neon runtime privilege hardening review (2026-10-28)

**Outcome: revised candidate prepared for SEPARATE hardening approval; no writes.**
Read the current guide/tracker and all three prior security SQL artifacts. Fresh
direct, verified-TLS, read-only catalog queries confirmed project damp-sun-42828904,
branch br-solitary-dawn-b400xlnv, database neondb, PostgreSQL 18.6, operator
neondb_owner. No privilege SQL, role creation/alteration, migrations or Auth executed.

Evidence:

- Runtime remains NOLOGIN/NOINHERIT/NOBYPASSRLS, no admin/replication flags, outgoing
  memberships, object ownership/dependencies or role settings. Expected creator
  ADMIN-only incoming membership remains unchanged. User tables/routines absent.
- Runtime currently has CONNECT/TEMP through PUBLIC, USAGE on public, and no database
  or schema CREATE. This is not the desired final privilege state.
- cloud_admin is provider superuser; neon_superuser/neon_service/neondb_owner remain
  trusted privileged identities, not restricted runtime identities. Provider role
  memberships and database/schema ownership/ACLs were inventoried without changes.
- Two cloud_admin public-schema default records grant neon_superuser WITH GRANT
  OPTION: tables DELETE/INSERT/MAINTAIN/SELECT/TRUNCATE/UPDATE; sequences SELECT/
  UPDATE/USAGE (nine flattened entries). These apply to the actual provider creator,
  not to future neondb_owner objects. Old hardening guard rejected their existence
  indiscriminately; deleting provider defaults was neither needed nor authorized.
- Revised provider-baseline SELECT matches all nine exact entries read-only. No
  broad whitelist for arbitrary managed grants or newly appearing creators.
- Updated read-only verification artifact: PASS, 22 statement results. Effective
  future application defaults reveal implicit PUBLIC function EXECUTE and type
  USAGE despite no stored neondb_owner default entries.
- New negative catalog artifact: PASS as diagnostic SQL. All denial flags true
  except temp_denied=false, correctly identifying unexecuted hardening. Application
  table fixture count=0: object-denial results are vacuous and RLS tests NOT RUN.

Changed files this task:

- security/runtime-role-hardening.sql: preserve exact provider default records;
  constrain default changes to neondb_owner, global/public-schema layers; assert
  effective defaults including implicit fallback; capture/check provider-default
  equality and provider/operator effective privilege equality before commit.
- security/runtime-role-verification.sql: classify creator/grantor/grantee; resolve
  implicit/global/schema app defaults; compare effective provider/runtime rights;
  report setting names without arbitrary private values; inspect RLS prerequisites.
- security/runtime-role-negative-tests.sql (new): read-only capability evidence,
  including column grants, function execution and explicit fixture-count warning.
- security/runtime-role-negative-test-plan.md (new): H01–H18 prepared for separately
  approved isolated fixtures, forbidden operations, real-session RLS isolation,
  spoof/replay/revocation/audit rollback and provider-preservation checks.
- tests/database/security.test.ts: offline artifact boundaries enforce sole
  application creator, only CONNECT/USAGE grants, no provider revokes/role changes,
  provider preservation guards and read-only negative-query surface.
- LOCAL_DATABASE.md P1-T02H and this tracker: root cause, exact effects, tests,
  trust limits, separate approval and recovery prerequisites.

Exact proposed privilege effects (NOT EXECUTED):

1. REVOKE TEMPORARY on neondb FROM PUBLIC (application-database scope only).
2. REVOKE ALL on neondb FROM runtime, GRANT CONNECT back; REVOKE ALL on public FROM
   runtime, GRANT USAGE back. No grant option/DML/sequence/routine permissions.
3. ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner only: REVOKE ALL FROM PUBLIC/runtime
   globally for TABLES/SEQUENCES/FUNCTIONS/TYPES/SCHEMAS/LARGE OBJECTS; also IN SCHEMA
   public for TABLES/SEQUENCES/FUNCTIONS/TYPES. No change to cloud_admin defaults,
   provider roles/memberships, system objects, other databases or login credentials.

PUBLIC TEMP change affects any PUBLIC-only consumers of neondb: there is no per-role
DENY overriding PUBLIC. All four inspected provider/operator identities currently
retain effective TEMP independently, and the candidate asserts their privilege
equality. Consumers must be re-inventoried immediately before separately approved
execution. PUBLIC CREATE is already absent; unexpected runtime CREATE now aborts.

Validation: whole-repository formatting, zero-warning ESLint, strict TypeScript and
all 12 offline database/security tests PASS. Initial static test incorrectly matched
the words ALTER ROLE inside a safety comment; corrected it to inspect non-comment
SQL and reran successfully. Read-only SQL artifacts and provider-baseline SELECT
executed successfully; no native execution/rollback/idempotence test of hardening.
Application runtime/UI unchanged; previous P1-T02G build and 12 browser passes remain
historical evidence, not rerun claims. No new dependencies.

Revised hardening candidate SHA-256:
`FE13BD94AD23FC658C29D05E9ECAF5C965203CF20D0C8D7282C8005E16D0639A`.
Previously executed restricted-runtime-role.sql remains unchanged at SHA-256
`C687A12F4ECF498AC8E7D3AF5CE42BAD0A3C147202A9968410D28013CEB10C95`.
Recompute bytes after any edit/line-ending conversion before seeking approval.

Execution prerequisites: explicit founder approval of revised hardening file/hash
and database-local PUBLIC TEMP impact; exclusive operator window; fresh verified
target/role/consumer/provider baseline; exact pre-state ACL capture; stop-on-error
transaction runner; independent post-verification of provider preservation and
only approved app ACL differences. Any drift aborts for review. Unknown commit
outcome requires read-only reconciliation, no automatic retry. Recovery inverse
SQL from exact baseline requires separate approval; never remove provider grants
or run blanket PUBLIC restoration, DROP OWNED or reset.

Remaining: live hardening execution only after approval; separate credential
activation; reviewed Auth/identity verifier, RLS/atomic-audit schema and two-company
security fixtures. NOLOGIN and lack of tables do not prove future RLS isolation;
provider/owner compromise is outside this runtime boundary. No real protected data
was queried and no credentials were displayed. No commit/push/deploy.

**Readiness: READY FOR SEPARATE HARDENING APPROVAL**, conditional on fresh matching
preflight and acceptance of the exact scoped PUBLIC change. Not approved/executed,
not ready for runtime login or application data integration.

## P1-T02I — final split privilege-hardening approval package (2026-10-28)

**Outcome: Package A ready for independent explicit approval. Package B remains a
separate PUBLIC TEMP consumer-impact decision. Neither executed or approved.**

Fresh verified direct READ ONLY queries reconfirmed damp-sun-42828904 /
br-solitary-dawn-b400xlnv / neondb, PostgreSQL 18.6, CURRENT_USER/SESSION_USER
neondb_owner. Runtime still NOLOGIN/NOINHERIT/NOBYPASSRLS, no admin flags, outgoing
memberships, ownership or role settings; expected incoming owner ADMIN-only
membership unchanged. Only shared user ownership is neondb_owner owning neondb.
No application relations/routines/fixtures. Current database/schema ACL baseline
matches P1-T02H. The exact two provider default records/nine grants are unchanged:
cloud_admin -> neon_superuser in public, tables DELETE/INSERT/MAINTAIN/SELECT/
TRUNCATE/UPDATE and sequences SELECT/UPDATE/USAGE, all WITH GRANT OPTION. No
application default-ACL entries yet; implicit PUBLIC function/type defaults persist.

### TEMP consumer evidence and uncertainty

Persisted consumer query in runtime-role-verification.sql returns 22 role identities
with effective TEMP: four independent of PUBLIC, eighteen dependent as role identities.
Known current LOGIN identities cloud_admin/neon_service/neondb_owner all retain TEMP
without PUBLIC. NOLOGIN neon_superuser also retains TEMP independently. The eighteen
PUBLIC-dependent NOLOGIN identities are unitrally_runtime, token_roles, pg_checkpoint,
pg_create_subscription, pg_database_owner, pg_execute_server_program, pg_maintain,
pg_monitor, pg_read_all_data, pg_read_all_settings, pg_read_all_stats,
pg_read_server_files, pg_signal_autovacuum_worker, pg_signal_backend,
pg_stat_scan_tables, pg_use_reserved_connections, pg_write_all_data,
pg_write_server_files. No current LOGIN identity was found dependent solely on PUBLIC.

These are potential privilege paths, not verified business/service usage. Actual
SET ROLE contexts can differ from the original login's privileges. token_roles
purpose is unverified, not assumed to be a UnitRally or harmless system role.
Snapshot sessions excluding inspector: cloud_admin client backend and pg_cron
launcher in postgres; no other neondb sessions. This differs from earlier transient
session counts but not privilege baseline; it does not demonstrate a neondb TEMP
dependency. Catalogs cannot exclude dormant scheduled jobs, external scripts,
provider token services or future users. Founder/operator confirmation and possibly
Neon support are prerequisites for B impact approval, not blockers for A.

### Separated exact candidates

Package A: security/runtime-role-hardening.sql, SHA-256:
`CADBC9D43A55E94BE43AA95F120ABC66CFA7964D2EC3A33E8F4D327E92FBB063`.

- Removed database PUBLIC TEMP revocation entirely. Capture/assert database PUBLIC
  ACL and runtime TEMP equality; effective TEMP remains true under current baseline.
- Proposed explicit runtime privileges only: REVOKE ALL then GRANT CONNECT on
  neondb; REVOKE ALL then GRANT USAGE on public, no grant option.
- Proposed application-creator default changes only: FOR ROLE neondb_owner REVOKE
  ALL FROM PUBLIC/runtime globally on six categories, additionally IN SCHEMA public
  on four applicable categories. Preserve exact provider defaults and privileges.
- Retain all target, role, membership, dependency, empty-object and provider guards.
  Safe incremental preparation while NOLOGIN and business access remain disabled.
  Adapter TEMP rejection remains unchanged; A alone is not full runtime hardening.

Package B: security/database-public-temp-hardening.sql, SHA-256:
`0ACF5AD2628B69A4FBA82F2A61A5880F6C85226BC5576E0BD81EAB554867307E`.

- Sole persistent operation: REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC.
- Independent guarded transaction and approval. Requires A's effective application
  default denial plus explicit runtime CONNECT/USAGE evidence first.
- Requires all default ACLs/non-TEMP PUBLIC ACL/provider effective privileges
  unchanged and runtime TEMP=false afterward. NOLOGIN remains. No other grants,
  default-privilege changes, login activation, role/schema/table changes.

The former combined P1-T02H hash is obsolete for execution approval. Neither package
inherits first-role approval. Recompute hashes after edits/line-ending conversion.

### Execution order, verification, recovery and acceptance

security/privilege-hardening-approval-package.md contains exact operation order,
expected delta, SQL verification queries and narrow recovery candidates. Full files
must be executed only after their own explicit approval, with BEGIN/guarded DO/COMMIT
boundaries, error-stop runner and exclusive operator window. Fresh preflight and
captured ACL/default baseline precede A. Independently verify A before any B
approval/execution; never automatically chain them. Both candidates require the
still-empty application database, so later schema objects require new review.

Post-A: no effective PUBLIC/runtime application defaults; explicit CONNECT/USAGE
only; exact provider preservation; database PUBLIC ACL/TEMP unchanged; NOLOGIN,
no ownership or new objects. Post-B: only PUBLIC TEMP removed, all default ACLs
unchanged, provider privileges retained, runtime TEMP denied. No credential activation.

Before commit errors: ROLLBACK/close/STOP. Unknown commit: reconcile read-only,
no blind retry or implicit repair. After commit, recovery needs separate approval
and exact baseline. For this baseline only, A inverse would remove its new explicit
CONNECT/USAGE and restore original application global PUBLIC FUNCTION EXECUTE/TYPE
USAGE; B inverse would restore only captured PUBLIC TEMP without grant option.
These are review candidates, not standing recovery authority. Never modify provider
defaults, DROP OWNED, CASCADE or reset. Re-review inverses if schema work intervenes.

Runnable now: readonly flags/memberships/ownership, capabilities, defaults/provider
inventory, TEMP consumer and offline scope checks. Updated verification artifact
PASS (23 statements); eighteen PUBLIC-dependent role identities confirmed.
Existing-object denial remains vacuous with table fixture count zero. Negative
test comments now require TEMP denial only after A+B, not A. Real login/SET ROLE,
DML/DDL, RLS/two-company isolation, spoof/replay/revocation/audit and transactional
write-preservation tests remain deferred to separately approved fixtures/sessions.

Changed files: split A/new B SQL, verification SQL, stage-specific negative-query
comments, new approval package, scope tests, LOCAL_DATABASE.md and this tracker.
No business/runtime adapter changes or dependencies. Formatting, ESLint, strict
TypeScript and all 12 offline database tests PASS. Full build/browser were not
rerun for this SQL/document/test-only task; previous results remain historical.

Recommendation: approve/verify A independently while resolving B consumer impact;
prepare reviewed Phase 1 schema/constraints/Auth identity/RLS/audit/two-company tests
offline. Do not execute migrations under A approval. Resolve TEMP denial and pending
Auth/identity design before enabling runtime credentials or business access. No
additional technical blocker to incremental A was found; first-write approval does
not authorize it and native write/idempotence/rollback testing remains unperformed.

No database grants/revokes/ALTER, role/schema changes, migrations, credentials,
Git commit/push or deployment performed. No connection strings/secrets printed.

## P1-T02J — approved Package A execution (2026-10-28)

**Outcome: COMMIT confirmed; expected state independently reconciled read-only.
Package B NOT EXECUTED.** Final read-only evidence completed at
2026-10-28T11:50:16.420Z. Approval trace: founder's explicit P1-T02J instruction
authorizing Package A only on damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb.

Read entire runtime-role-hardening.sql and its approval package. SHA-256 matched
P1-T02I, and bytes were rechecked immediately before execution:
`CADBC9D43A55E94BE43AA95F120ABC66CFA7964D2EC3A33E8F4D327E92FBB063`.
No SQL file changed. Scope inspection confirmed only explicit runtime CONNECT/USAGE
reset/grants and ten fixed application-creator default-privilege revokes. No
database PUBLIC TEMP revocation, role/provider-default alteration or schema DDL.

Fresh read-only preflight PASS: exact project/branch/database, CURRENT_USER and
SESSION_USER neondb_owner, PostgreSQL 18.6 (fd34222), verified certificate/hostname
and required SCRAM channel binding. Reviewed 22 role identities, runtime flags,
13 managed/creator memberships, ownership, public/schema/database ACLs, no explicit
runtime privileges, no role settings, only plpgsql, no other neondb sessions and
exact empty-object guard matched baseline. Provider defaults were exactly the two
cloud_admin records/nine grant entries reviewed in P1-T02H/I. No application default
ACLs existed. Target search path matched baseline before fixed local search path.

Executed only the unchanged full Package A file using its own transaction:
BEGIN → three SET LOCAL statements → guarded DO → COMMIT. Server confirmed COMMIT;
no SQL execution error or execution retry occurred. Its guards validated provider
default/privilege equality, preserved PUBLIC database ACL/TEMP, denied application
effective defaults and kept runtime NOLOGIN/NOBYPASSRLS.

### Verification assertion failures and read-only reconciliation

Initial independent checker stopped with exact non-secret error
`BASELINE_MISMATCH:post_ownership`: it incorrectly demanded the entire ownership
inventory stay unchanged even though ALTER DEFAULT PRIVILEGES legitimately creates
two neondb_owner-owned pg_default_acl records. All writes stopped; no package retry.
Read-only reconciliation confirmed the only ownership delta was those two records;
runtime owns nothing and no business objects were created.

A further strict ACL-string checker stopped with `SCHEMA_ACL_DELTA`: it assumed
neondb_owner would be the schema grantor. Actual public owner is pg_database_owner,
so PostgreSQL records USAGE granted by pg_database_owner, whose authority is
implicitly available to the database owner. Read-only query confirmed that authority.
This was a checker assumption, not a failed SQL operation or an extra privilege.

Final independent READ ONLY inventory (23 statement results) and negative-capability
artifact succeeded and were reconciled by actual ACL entries/expected deltas:

- Explicit runtime database grant: CONNECT, grantor neondb_owner, no grant option.
- Explicit runtime schema grant: public USAGE, grantor pg_database_owner, no grant
  option. Other database/schema ACL entries match pre-state exactly.
- Database PUBLIC CONNECT/TEMP and schema PUBLIC USAGE remain unchanged. Runtime
  effective CONNECT/USAGE/TEMP=true, database/schema CREATE=false.
- Runtime still NOLOGIN/NOINHERIT/NOBYPASSRLS, non-superuser, no CREATEDB/CREATEROLE/
  replication, no outgoing memberships or ownership; expected incoming owner
  ADMIN-only membership unchanged. Negative evidence temp_denied=false is expected.
- Exactly two new global application default records: TYPES USAGE and FUNCTIONS
  EXECUTE to neondb_owner only, no grant option. Effective global+schema PUBLIC/
  runtime app-default query returns ZERO rows, including implicit-default fallback.
- Both cloud_admin -> neon_superuser default records and all nine grant-option
  entries unchanged; provider/operator CONNECT/CREATE/TEMP/schema rights unchanged.
- Ownership retains neondb_owner's database plus its two default-ACL records only.
  No application tables/types/routines/schema objects, fixture count zero. Object
  denial remains vacuous and tenant-data/RLS acceptance is not claimed.

No write after the approved commit was attempted; reconciliation used SELECT and
READ ONLY verification files only. No automatic retry, repair, recovery grants or
Package B execution. Native first execution succeeded; repeatability/rollback was
not experimentally tested or inferred from this one success.

Remaining blockers: separate PUBLIC TEMP consumer-impact decision/Package B
approval, inactive runtime credentials, pending Auth/trusted identity/RLS/atomic
audit design and separately approved schema/fixtures. Keep adapter TEMP gate and
NOLOGIN unchanged. Package A completion does not authorize credential activation,
business integration, migrations, authentication or deployment.

Only this tracker changed locally. SQL artifacts and approved specifications remain
unchanged. No secrets/URLs printed, environment edits, reset, commit, push or deploy.

## P1-T03B — offline Auth and Phase 1 schema preparation (2026-10-28)

**Status: OFFLINE PREPARATION IMPLEMENTED / CANDIDATE REVIEW REQUIRED. No Neon
connection or write. Package A not repeated; Package B not executed.**

Founder approval recorded in DL-P1-020: self-managed Better Auth, no public/implicit
signup; manager delegation restricted to explicitly authorized property scope.
DL-P1-022 remains PROPOSED/NOT APPROVED for verifier/key custody/rotation and trusted
transaction identity. No unrelated approvals or staff policies changed. Older SDD
Auth-pending/managed-provider proposals are superseded only for provider selection
by the latest founder instruction/Decision Log precedence, not silently generalized.

### Prepared artifacts

- src/lib/db/schema.ts: 22 typed Drizzle tables. Four private Better Auth core tables
  (user/session/account/verification), separate UUID profiles/companies/memberships,
  properties/optional blocks/mandatory floors/units, roles/permissions/scoped grants,
  delegation ceilings, invitation intents/intended grants, provisioning intents and
  audit events. Composite tenant/parent FKs, effective dates, partial active-label/
  building-unit uniqueness, archive metadata, versions, timestamptz and nullable
  unresolved business fields. No role templates, operational grants or actual ceilings.
- db/migrations/0000_p1_foundation_candidate.sql and Drizzle snapshot/journal: offline
  generated schema, constraints/FKs/indexes and ENABLE RLS. Journal entries indicate
  local candidate order only; NOTHING has been applied to Neon.
- db/migrations/0001_p1_security_deny_candidate.sql: custom, explicitly enumerated
  22-table FORCE RLS/PUBLIC-runtime denial, private Auth-schema denial, immutable
  audit UPDATE/DELETE/TRUNCATE triggers. No permissive policies, data grants,
  credentials, key material, role creation or provider-default changes. Review custom
  SQL separately from snapshots and apply the whole batch only in an approved
  guarded transaction. No apply command added; tooling config remains credential-free.
- src/server/auth/prepared-options.ts: inert BetterAuthOptions checked at compile
  time, explicit Drizzle model map, all login methods currently disabled, public
  signup/account linking disabled, no social providers, Secure-cookie preference
  and session-cookie cache disabled. No betterAuth/adapter instance or route mounted.
- src/server/auth/permission-contract.ts: canonical catalog v1 (19 keys) and pure
  offline delegation specification oracle, tested against synthetic explicit
  permissions. Not HTTP-authoritative evidence or a replacement for future SQL checks.
- src/lib/db/package-a-verification.ts plus regression tests: validates complete
  typed snapshots; allows exactly two migration-owner default-ACL ownership records
  and actual public schema-owner grantor pg_database_owner. Denies other ownership,
  provider/PUBLIC ACL, role/member, TEMP, grant-option, scope and missing-evidence
  drift. Previous bad assertions were one-off scripts; no persistent runner existed.
- Read-only runtime-role-verification.sql now shows the two specific default-ACL
  records and actual schema-owner/grantor semantics. Not executed on Neon this task.
- security/phase1-auth-schema-preparation.md: full invitation lifecycle, SDK/core
  mapping, transaction/session/identity/RLS contract, exact implementation gaps and
  DDL versus activation gates. Database guide, migration README and boundary README
  updated without changing existing dashboard/demo application behavior.

### Authentication and security contract

Pin Better Auth and @better-auth/drizzle-adapter to 1.7.14. Metadata-only getAuthTables
test verifies each core field and required nullability against explicit private
Drizzle table mapping. No plugin schema assumed. Email/password versus passwordless,
email transport, session/invite/rate/origin settings and recovery authority remain
pending; installed SDK does not enable any method. Core session/verification bearer
material remains private, not claimed universally hashed by the SDK.

Invitations require fresh inviter authority, explicit manager ceilings/current own
permissions, durable intent/digest/dedupe, independent recipient email ownership
proof, explicit server-only account provisioning (never generic signup), current
inviter/role/delegation revalidation, single-use locked consumption and scoped
grant/membership/audit activation atomically. External Auth/email effects are retryable
intents, not a distributed transaction. Suspended targets, forwarded/replayed tokens,
broadened role contents and revoked inviter authority deny; no default grants.

Proposed RLS bridge: fresh opaque session -> immutable profile mapping -> company
membership selection -> one pg/Drizzle interactive transaction -> canonical signed
purpose/session/actor/company/db/backend/full-transaction/nonce/expiry envelope ->
DB verification plus live session/scope checks. Raw selectors/GUCs grant nothing.
Current SQL denies all access without policies. Lock-order/revocation serialization,
key handling/constant-time crypto, private session projection and minimal helper/Auth
role privileges are not implemented/approved. Mutation+audit and rollback/pool cleanup
must be proven before data access. No owner fallback or claim of completed live RLS.

### Tests and evidence

- Added exact dev dependency @electric-sql/pglite 0.5.12 for disposable in-memory
  PostgreSQL tests, with no URL, directory or private environment read. Test-only
  fixture role/grant/DDL operations do NOT run on Neon. Existing UI/demo preserved.
- npm run test:db-config: PASS, 20 tests, including pinned SDK schema contract,
  Package A positive/negative deltas, tenant/composite FK failures, mandatory floor,
  normalized duplicate/archive reuse/restore conflict, no-block floor uniqueness,
  area pair checks, invitation replay/consumption/scope checks, private Auth access
  denial, default-deny FORCE RLS, audit immutability and atomic migration rollback.
- Embedded SET ROLE test proves default-deny behavior only, not a real Neon login,
  signed-session bridge, scoped positive RLS or concurrency. No actual staff policy
  or customer fixture was seeded. Neon collation/Unicode normalization parity remains
  pending; candidate SQL trim is narrower than demo JavaScript Unicode trim.
- npm run check: formatting/lint/strict types/build passed before SDK pinning; final
  post-SDK results recorded below. Earlier generated JSON formatting and strict
  indexed-access type errors were fixed, not hidden. Offline Drizzle generation
  initially hit sandbox spawn EPERM; local worker-enabled rerun generated candidates.
- npm run db:check: PASS, journal/snapshot consistency; generation/check have no URL.
- npm run test:demo: PASS, 3 synthetic repository tests. Browser suite passed 12
  desktop/mobile cases (26.7s) before final SDK pin; final evidence recorded below.
- Package install reports the same four moderate audit findings as earlier tooling;
  no unrelated force upgrade or audit fix performed.

Candidate migration SHA-256 values:

- 0000: AF15139B7CC8656EA0EABF88763443F51B8DE3D9BBF024DDF16D0C497A41E358
- 0001: EBB022BD6A252AFDF9699763E93263D91BACC197202885AB105C6BEC0A1443C0

Previously applied Package A SQL remains unchanged at
CADBC9D43A55E94BE43AA95F120ABC66CFA7964D2EC3A33E8F4D327E92FBB063.

### Remaining before DDL approval / activation

First deny-only schema batch requires exact SQL/target/operator/transaction/recovery
approval and schema/normalization review, independent of Package A authorization.
No remote schema write is authorized now. Review SDK/schema compatibility evidence;
no implicit new Auth role or credentials. Unresolved signer/login settings do not
prevent independent review of safe deny-only DDL, but access must stay disabled.

Before CRUD/Auth activation: resolve DL-P1-022, authoritative session projection,
key custody/rotation, Auth/helper least-privilege policies, Package B/TEMP denial,
actual role defaults/ceilings and live configuration. Implement/review lifecycle
active-ancestor/archive/reparenting locks, optimistic versions, invitation/grant
transactions and atomic domain audit. These are not supplied by partial indexes,
FKs or audit immutability alone. No permissive placeholder functions/views provided.
Actual two-company authenticated RLS/concurrency/security tests and owner policy
gates remain. Both Package B's old empty-schema guard and future migration runner
need review if DDL proceeds first; never bypass a guard silently.

No Neon access, application writes, Auth activation/UI, migration application,
credentials, Package A/B execution, Git commit/push or deployment. Only offline
preparation and local embedded fixtures executed. Prior unrelated dirty files kept.

Final P1-T03B state: npm run check PASS after SDK pinning (format/lint/strict types/
production build); npm run db:check PASS; all 20 offline DB/security tests PASS;
all 3 synthetic demo tests PASS; final post-SDK production browser suite all 12
desktop/mobile cases PASS (1.3m, no retries). Documentation formatting, git diff
--check and separate candidate SQL trailing-whitespace scan PASS, with only existing
Git LF/CRLF conversion warnings. Migration hashes above remain unchanged.
Next bounded task: review the exact deny-only schema batch and normalization
contract for approval, without enabling Auth or applying migrations implicitly.

## P1-T03D — migration blocker corrections (2026-10-28)

**Status: OFFLINE CORRECTIONS / FINAL APPROVAL REVIEW PACKAGE. No Neon access or
writes; neither migration executed remotely. No grant/login/Auth/Package B changes.**

### Implemented

- Shared identifier contract in src/lib/validation/identifiers.ts: explicit Unicode
  edge whitespace, NFC, deterministic ASCII/selected Latin case pairs and uncased
  Urdu whitelist. Unsupported mappings/characters reject explicitly. Demo block,
  floor and unit validation consumes this same contract; free-text building names
  are preserved. Existing É/composed-accent behavior is retained. Generated SQL
  uses Unicode escapes after the first embedded run exposed Drizzle serialization
  problems with raw control/quote literals; corrected SQL is actually exercised.
- Audit/provisioning composite tenant FK plus parent unique key; independent request
  FK retained for NULL-company historical operator events. Cross-company references,
  nonexistent requests and conflicting reassignment reject; pre-company history stays.
- Finite valid grant dates and two native company/property GiST exclusion constraints
  for half-open effective intervals, revocation truncation and scheduled cancellation.
  Private btree_gist installation is part of proposed 0001, not executed on Neon.
  Stable grant UUID supplies future retry identity; no grant API/defaults introduced.
- Finite positive paired unit area in PostgreSQL and shared Zod validation.
- Regenerated 0000/snapshots offline in isolated temporary output, preserving original
  two journal tags/timestamps; extended custom 0001 reviewed independently of snapshots.
  phase1-package.json stores exact proposed hashes, never an approval.
- Prepared scripts/phase1-migrations.ts and scripts/lib/phase1-migration-package.ts:
  default offline plan, exact package/approval/target/direct-owner checks, strict TLS,
  read-only preflight, baseline evidence, repeated guards before DDL, advisory lock,
  fixed search paths, bounded transaction, private tracking creation and both files
  in one transaction, deny-only postconditions and separate read-only verification.
  Unknown commit/rollback outcomes stop for reconciliation; no retry/drop/reset path.
- Added approval package/operator/recovery notes; LOCAL_DATABASE.md and migration
  README point to current instructions. Approved SDDs/decision statuses untouched.

### Evidence and limitations

Embedded PGlite tests instantiate only in-memory databases, load btree_gist from the
existing pinned dependency and never read private environment configuration. Added
identical JS/SQL normalization vectors, audit mismatch/pre-company tests, temporal
overlap/history/duplicate tests and area regressions. Guarded runner tests use fake
catalog/network results for failure paths; actual postcondition SQL also runs on
real embedded objects/tracking and detects a deliberately removed FORCE RLS flag.

Existing demo tests initially caught an accented-identifier regression in the first
bounded whitelist. Fixed via explicit shared Latin pairs, without changing tests
to weaken that requirement. Earlier successful 29-test database run preceded this
last parity correction; final validation evidence follows below when complete.

PGlite Promise submissions are queued through one backend, not independent concurrent
transactions. Native UNIQUE/GiST EXCLUDE provide concurrency enforcement; live/native
multi-session rehearsal remains unverified. No postgres/initdb/pg_ctl executable on
PATH. No Docker, external infrastructure or unrelated package installation attempted.

### Remaining gates

Fresh read-only Neon target/ACL/extension preflight and explicit approval of revised
hashes, private extension installation, tracking DDL and runner/recovery procedure.
No authorization to execute is inferred from target identity or Package A approval.
Actual Neon installation, rollback/rebuild and multi-session behavior remain future
evidence. DL-P1-022, Auth settings/helper roles, actual staff ceilings, audit audience,
first-admin recovery, lifecycle/atomic domain operations and Package B remain separate
activation gates. See security/phase1-migration-approval-package.md. No commit/push/deploy.

### Final P1-T03D verification

- npm run check: PASS (format, zero-warning ESLint, strict TypeScript, production build).
- npm run db:generate: PASS, no schema changes after regenerated snapshots; no third
  migration created. npm run db:check: PASS.
- npm run test:db-config: PASS, 29 tests on final candidates/runner. Bundled PostgreSQL
  reports 18.6 with btree_gist 1.8; the candidate pins that extension version.
- npm run test:demo: PASS, all 3 existing tests, including accented NFC identifiers.
- CI=1 npm run test:e2e: PASS, all 12 desktop/mobile tests (25.1s). An initial browser
  run exposed free-text search using strict identifier validation; the search-only
  caller now keeps Unicode/empty text matching separate. Full browser rerun passed.
- Default offline runner --plan: PASS, no environment file or network access. A
  sandboxed tsx plan invocation hit spawn EPERM; the worker-enabled local rerun
  passed. No application/business dependencies added or external services used.
- .gitattributes pins migration SQL/manifest LF for cross-platform hash stability.
  Exact final SHA-256: 0000 c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e;
  0001 97ac780936ae1904721168132ca546003b88f8d15e9b78f70e8e6521271147a2.
  Batch hash 8c4e7f9b4b3ffea9d6a93528da7233f15a40d25052b1ef81cb2b83f3397d72f8.
- git diff --check: PASS; existing LF/CRLF warnings only. Prior unrelated dirty work
  preserved. No Neon connection, SQL write, credential/approval record, migration
  execution, Package B, Auth activation, commit, push or deploy.

**Verdict: READY FOR FINAL MIGRATION APPROVAL REVIEW**, not ready/authorized to
execute now. Next bounded task: independently review the exact manifest/SQL/runner,
then request a fresh read-only Neon preflight and explicit founder execution scope
covering extension/tracking/table/security DDL and recovery. No business-policy
approval is inferred; actual provider and multi-session evidence remain pending.

## P1-T03F — trusted extension ownership blocker (2026-10-28)

**Status: OFFLINE CORRECTION; PROPOSED PACKAGE, NOT EXECUTION APPROVAL.**

P1-T03E fresh read-only preflight matched the confirmed Neon target and Package A,
but the extra PG18.6 non-superuser probe found bootstrap-owned btree_gist functions.
The old REVOKE left 212 PUBLIC EXECUTE grants, conflicting with a broad zero-grant
postcondition; the earlier full-package test had incorrectly used SUPERUSER. No
Neon extension/migration write occurred in that review or in P1-T03F.

### Implemented correction and security boundary

- 0001 removes ONLY REVOKE ALL ON ALL FUNCTIONS IN unitrally_extensions. No ownership,
  provider-role/default/ACL change, function grant or superuser fallback is added.
  Private schema REVOKE, 22-table FORCE/ENABLE RLS, application table denial,
  append-only audit function EXECUTE denial/triggers and transaction boundaries remain.
- New scripts/lib/function-security.ts verifies exact extension/version/schema/owner,
  212 direct pg_depend function members, bootstrap OID 10 + superuser ownership,
  invoker C language and expected owner/PUBLIC-only nongrantable ACLs. Any unrelated
  private-schema function, foreign member/owner, definer, moved member or extra ACL
  rejects; COALESCE guards against NULL membership slipping through the predicate.
- Effective runtime schema USAGE/CREATE must deny, schema ACLs owner-only and runtime
  outgoing memberships absent (including SET ROLE paths with NOINHERIT). Application
  functions across public/Auth/tracking remain migration-owned, invoker-only,
  owner-only ACLs and effective runtime EXECUTE denied. Fixed audit helper required.
- PUBLIC EXECUTE on native extension objects is preserved, not mistaken for an
  application grant. Qualified function/type lookup denies without schema USAGE.
  PostgreSQL index machinery may invoke native support routines during authorized
  queries; that supplies neither data permissions nor RLS bypass. Do not share
  privileged sessions/plans with runtime or claim protection from bootstrap/native
  extension compromise. See the updated approval package for exact trust limits.
- Full-package fixture now runs as NOSUPERUSER/BYPASSRLS neondb_owner, mirroring the
  Neon migration attribute boundary; bootstrap session is fixture setup only.
  Added tests/database/extension-security.test.ts covering qualified call/type/CREATE
  denial, application PUBLIC/runtime grants/definers, unrelated bootstrap-owned
  functions, altered extension-member ownership, schema ACLs, role assumption and
  actual table/Auth/RLS denials. No test fixture SQL targets Neon.

### Package and verification evidence

0000/schema/snapshots/journal unchanged. Manifest remains PROPOSED_NOT_APPROVED.
0000 SHA-256 c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e.
0001 SHA-256 3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb.
Batch ad6b8939c54faed4ddd99de4214bb0216174a26e0e1a55a121d902efa71ad923.

All 34 offline database/security tests PASS after the ownership correction. Final
run uses `npx --no-install tsx --test --test-concurrency=1 tests/database/*.test.ts
tests/database/setup-environment.test.mjs` (75.9s) to reduce embedded-engine memory
pressure; default parallel run also passed 34 tests (182.3s). PostgreSQL 18.6 and
btree_gist 1.8 explicitly asserted. Full build/browser results follow after completion.
No dependencies installed. Approved business policies/decision statuses unchanged.

Still required: fresh read-only Neon preflight, independent final package review
and explicit founder approval before any schema/extension/tracking write. No runtime
activation, Package B, Auth or new module is authorized. Real multi-session/Neon
execution remains unverified; unexpected provider ownership/version must stop, not
trigger privilege repair. No commit, push, deployment or credentials disclosed.

### Final P1-T03F verification and readiness

- npm run check: PASS, formatting/zero-warning ESLint/strict TypeScript/production build.
- npm run db:generate: PASS, no schema changes or third candidate; db:check PASS.
- Offline database/security suite: 34/34 PASS, including full non-superuser package
  postconditions and five extension/access regression cases on PostgreSQL 18.6.
- npm run test:demo: 3/3 PASS. CI=1 npm run test:e2e: 12/12 PASS (40.1s).
- Offline --plan, manifest hashes, LF/trailing-whitespace scan and git diff --check:
  PASS. Existing Git line-ending warnings only. Original candidate order/journal
  preserved; no dependencies or unrelated application features changed.
- Changed in this task: 0001, phase1-package.json, runner function-security helper/
  integration, non-superuser runner fixture, extension-security tests, migration
  README, approval package, LOCAL_DATABASE.md and this tracker. 0000 unchanged.

**Verdict: READY FOR FINAL MIGRATION APPROVAL.** This is permission to review the
corrected offline package, not authorization to execute. Next bounded step: independent
review plus fresh read-only Neon preflight, then explicit founder approval of exact
SQL/batch, private extension/tracking DDL, operator and transaction/recovery scope.
No Neon connection/write, credential activation, Package B, Auth implementation,
commit, push or deployment was performed in P1-T03F.

## Milestone 1 — Phase 1 Neon foundation executed (2026-10-28)

**Status: COMMITTED AND INDEPENDENTLY VERIFIED.** Founder explicitly authorized
the exact reviewed Phase 1 package in this conversation, including btree_gist 1.8,
private Drizzle tracking initialization and both candidate migrations. This entry
supersedes historical unapplied/pending-execution statements for this exact package
only. It does not approve pending business policies, Auth or runtime activation.

### Target, authorization and execution evidence

- Target: damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb, PostgreSQL
  18.6 (fd34222), direct migration operator/session user neondb_owner.
- Preserved all pre-existing tracked/untracked work. No application code, approved
  SDD, migration candidate, manifest or runner changed during this milestone.
- Fresh `npx --no-install tsx scripts/phase1-migrations.ts --preflight` returned
  READ_ONLY_PREFLIGHT_PASS. Exact target/operator, empty schema inventory, runtime
  flags/membership/ownership, Package A ACLs and provider default baseline matched.
- SHA-256 0000: c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e.
- SHA-256 0001: 3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb.
- Batch: ad6b8939c54faed4ddd99de4214bb0216174a26e0e1a55a121d902efa71ad923.
- Recorded the actual founder authorization in ignored, non-secret local evidence:
  `.unitrally/milestone1-approval-1793208022402.json`. Manifest stays unchanged;
  its historical PROPOSED_NOT_APPROVED label is not the execution authority or
  database migration history. The founder message and exact local approval record
  supply authority; the committed Drizzle rows supply application evidence.
- Executed ONCE via `npx --no-install tsx scripts/phase1-migrations.ts --execute
  --approval .unitrally/milestone1-approval-1793208022402.json`.
- Guarded runner saved baseline `.unitrally/p1-schema-1793208044114-34752.json`,
  repeated guards under its transaction lock, initialized tracking, applied 0000
  then 0001 and passed precommit postconditions. COMMIT succeeded; a separate TLS,
  read-only connection returned COMMITTED_AND_INDEPENDENTLY_VERIFIED. No retry,
  reset, repair, rollback or uncertain-commit reconciliation was needed.

### Independently verified resulting state

- All 22 application/Auth tables exist: 18 in public and account/session/user/
  verification in private unitrally_auth. New private schemas unitrally_auth,
  unitrally_extensions and drizzle exist. Existing public schema preserved.
- btree_gist 1.8 installed in unitrally_extensions; reviewed 212 bootstrap-owned,
  invoker C function members verified without changing provider-owned function ACLs.
- Private drizzle.__drizzle_migrations table and SERIAL sequence exist; exactly
  two tracking entries match approved SQL hashes and original journal timestamps.
- Independent catalog inventory: 42 foreign keys; 2 GiST exclusions
  grant_company_no_overlap/grant_property_no_overlap; all 230 application/Auth
  constraints validated; all 55 indexes valid/ready, including all 12 explicitly
  declared indexes. Counts exclude the separate tracking table/index/sequence.
- All 22 application/Auth tables and the tracking table have ENABLE/FORCE RLS;
  no RLS policies exist. Audit mutation/truncate triggers and safe invoker helper
  present. Runtime effective application/tracking table access count is zero.
- Runtime remains NOLOGIN/NOINHERIT/NOBYPASSRLS, without elevated flags, outgoing
  memberships or ownership. Private schemas deny runtime access. Roles, memberships,
  default ACLs, database ACL/TEMP and public-schema ACL match the saved baseline.
- PUBLIC TEMP retained. Package B, new credentials, application users/business
  seeds, permissive policies, application grants and Better Auth were not executed.

### Remaining activation gates and next milestone

The database foundation exists; authenticated application access is still disabled.
Milestone 2 may begin with bounded offline design/tests for DL-P1-022 trusted identity
verification and the restricted Better Auth access strategy. Before activation,
resolve verifier/key custody/rotation/transaction binding, Auth/session/email/origin
settings, first-admin/recovery authority, explicit staff grants/delegation ceilings,
atomic invitation/grant/audit and lifecycle services, and live tenant/revocation/pool
security tests. Audit read/retention policy remains pending. Package B requires a
new review because its old empty-schema guard no longer applies; never bypass it.
Do not rerun this migration batch: any correction requires a separately reviewed
forward migration. No commit, push, deployment or credential exposure occurred.

### Milestone 1 final validation

- `npm run check`: PASS (formatting, zero-warning ESLint, strict TypeScript,
  optimized production build; existing dashboard and demo routes preserved).
- `npm run db:check`: PASS, migration journal/snapshot consistency unchanged.
- `npx --no-install tsx --test --test-concurrency=1 tests/database/*.test.ts
  tests/database/setup-environment.test.mjs`: PASS, 34/34 (67.8s), using only
  isolated embedded PostgreSQL for constraint/security write tests.
- `npm run test:demo`: PASS, 3/3.
- `CI=1 npm run test:e2e`: PASS, 12/12 desktop/mobile tests (58.9s).
- Separate read-only inventory verifier: PASS; saved baseline and all catalog
  postconditions rechecked after commit, including actual effective runtime denial.
- `git diff --check`: PASS (existing LF/CRLF warnings only). SQL hashes rechecked
  unchanged after execution. Local approval/baseline/verifier/test-log evidence is
  under ignored .unitrally; no secrets are included or printed.

**Outcome: Milestone 1 PASS.** No execution blocker remains. Ready for Milestone 2
security/Auth preparation within the pending approval gates above; not ready to
enable authenticated application database access or live onboarding.

## Milestone 2 — local Auth, scoped access and identity bridge (2026-10-28)

**Status: SAFE LOCAL IMPLEMENTATION; REMOTE ACTIVATION BLOCKED.** Founder authorized
application/UI/tests and offline candidates only. Prior dirty work preserved. No
Neon connection, remote SQL write, role/login activation, Package B, real account,
seed, commit, push or deployment occurred in this milestone.

### Implemented and test boundaries

- Better Auth factory uses actual pinned Drizzle adapter/private table map and
  transactions, explicit HTTPS origin/secret/session settings, Secure/HttpOnly
  SameSite=Lax cookies, disabled cache/account linking/social/password login and
  deny hooks for user/account/session creation. Login method remains unapproved.
- Runtime accessor deliberately returns null; no environment flag can activate
  unreviewed Auth database access. Auth URL configuration accepts only pooled
  unitrally_auth_runtime credentials and has no admin/direct/runtime fallback.
- Auth handler routes only session lookup/sign-out; all signup/other SDK paths
  deny. /login truthfully explains pending activation, /secure requires a fresh
  verified session server-side, and logout UI handles error/pending responses.
  Dashboard/Building Management remain disconnected synthetic demo routes.
- Fresh session principal checks verified ownership, subject binding and expiry;
  canonical company/property permission evaluation preserves scope and denies
  suspended/revoked authority. Existing delegation contract retains explicit
  ceilings and no self/company-admin escalation. No real default grants invented.
- Invitation capability/digest and acceptance orchestrator enforce verified exact
  recipient binding, expiry/replay/revocation checks and transactionally coupled
  consumption/grant/audit calls after reauthorization of stored intent. Tested
  adapter is synthetic; a real locked transactional DB adapter is NOT implemented.
- Signed identity context and one-handle transaction orchestrator bind trusted
  principal/session, company/action, database, PID/full xid, expiry and nonce.
  Missing permission evidence/role verification failures deny; failed/uncertain
  clients destroy, no retry. No production pool or operational writes enabled.
- New offline security SQL proposes two NOLOGIN roles, private helper/crypto schemas,
  empty protected key table, pgcrypto 1.4, verified-context hierarchy SELECT policies
  and separate Auth-table-only adapter access. FORCE RLS remains in effect. An
  explicit interlock prevents accidental application; no new journal entry exists.
- Real pinned SDK offline integration verifies synthetic session lookup/signup
  denial/logout; isolated PostgreSQL exercises non-superuser candidate setup,
  MAC/transaction binding, cross-company/property denial, live membership/session
  checks, runtime key/Auth-table denial and forbidden writes. This is NOT live Neon
  end-to-end Auth/RLS or multi-session/pool concurrency evidence.

Detailed files, contract, limits, sources and exact future approval actions:
security/milestone2-implementation.md. Approved SDDs/decision statuses and applied
migration hashes/journal remain unchanged. No dependency installation was needed.

### Remaining gates

Approve login/verified-recipient/recovery/email/origin/session/invitation settings,
first-admin authority and actual staff role/ceiling grants. DL-P1-022 remains pending:
key custody/rotation, issuer/session binding, vetted constant-time comparison and
revocation/lock semantics need independent review. Native live pgcrypto capability,
helper roles/ACLs, real restricted pool integration and concurrency tests remain.
Current candidate is READ-ONLY business access; atomic domain mutation/audit and
real invitation activation functions remain unimplemented and must precede writes.
Package B needs revised populated-schema guards and separate approval. Remote DDL/
policy/grants, keys and login credentials each need an exact guarded approval
package; none is authorized by Milestone 2. No end-to-end/live Auth claim is made.

### Milestone 2 final validation and readiness

- `npm run check`: PASS on final local implementation: formatting, zero-warning
  ESLint, strict TypeScript and production build. Fixed ordinary test-hook and
  Drizzle Client/Pool typing defects found during validation.
- `npm run db:check`: PASS. Applied 0000/0001 hashes remain exactly unchanged.
- Serial complete database/security suite: 41/41 PASS (95.9s). After final Auth
  boundary/interlock improvements, all 7 Milestone 2 tests reran PASS (17.7s).
- `npm run test:demo`: 3/3 PASS. `CI=1 npm run test:e2e`: 14/14 PASS (38.9s),
  including new desktop/mobile protected-route and disabled-registration checks.
- Corrected offline PostgreSQL role setup: creator ADMIN membership is not
  self-regranted; object ownership changes occur only after construction, temporary
  SET access is removed and restricted role flags/outgoing memberships are checked.
  Candidate interlock is inside BEGIN, proven to abort before any candidate role
  exists. Tested pgcrypto version is pinned 1.4; actual Neon availability is pending.
- Prepared unused Auth connection wrapper validates fresh client transport/role
  evidence and effective table/column grants outside the four Auth models. Offline
  tests prove Auth-table access and business-table denial under its intended role;
  no real credentials/socket/pool activation is claimed.
- `git diff --check`: PASS, existing line-ending warnings only. No actual credentials
  added; new secret names are commented future examples, fixtures use .invalid and
  explicit synthetic values. Prior work and approved decision statuses preserved.

New code: src/server/auth/{auth-factory,session-contract,runtime,http,authorization,
invitations,identity-context,transaction,environment,database}.ts; Auth API route;
login/secure pages; logout component; tests/database/milestone2.test.ts and browser
auth tests. Updated .env.example, README, LOCAL_DATABASE and this tracker. New
security guide and gated SQL candidate are under docs/02-management/security/.
No dependencies, existing application features or applied migrations changed.

Safe local scope delivered; live authentication/company operations remain blocked.
Next small task: independent review of the bounded security candidate and pending
login/identity settings, then a new guarded execution package for separate approval.
Milestone 3 database-backed workflows must wait for real restricted Neon sessions,
verified Auth/RLS/revocation/pool behavior and atomic domain services. No claim of
completed end-to-end authentication or production authorization is made.

## Milestone 2B — invitation/password and activation package

**Status: IMPLEMENTED LOCALLY; PROPOSED SECURITY PACKAGE; NO REMOTE ACTIVATION.**
Latest founder task selects invitation-only email/password and authorizes conservative
technical defaults/local implementation only. No Neon connection/SQL, credential,
live user/email, Package B execution, infrastructure change, commit/push or deploy.
All prior working-tree changes and the executed 0000/0001 SQL hashes are preserved.

### Implemented

- Actual pinned Better Auth email/password, verified-email enforcement, explicit
  password/session/reset/rate defaults, trusted-origin reset delivery injection and
  reset revocation/replay handling. Signup/social/implicit creation remain denied.
- Server-only invitation ownership-proof capability and narrowly scoped enrollment
  hooks; SDK adapter transaction atomically creates invited Auth user/credential.
  Existing recipients cannot have credentials silently replaced. No public enrollment
  route, real email driver or production challenge repository exists yet.
- Prepared login/reset forms, no-referrer/token-history cleanup and generic reset
  responses that preserve CSRF/rate denial. Live runtime accessor remains null;
  inactive screens accept no real credentials. Existing synthetic demos preserved.
- Explicit minimal administrator/setup/manager/reader proposals and delegation
  ceiling, all PROPOSED_NOT_APPROVED; no seeds. Fresh server permission guard and
  fail-closed operator/approved-recipe provisioning transaction protocol added.
- Corrected SQL verifier separates authenticated context from action permission;
  strict UUID binding, current Auth evidence with column-only grants, live scoped
  role checks and private helper functions. No admin credential fallback.
- New invitation RPC/caller uses transaction-bound context, company advisory lock,
  key/session/user row locks, current verified recipient and stored inviter checks,
  exact role/permission ceilings and explicit stored grant intervals. Membership,
  scoped grants, invite consumption and immutable audit commit together or rollback.
  Runtime still has no direct membership/grant/audit writes. Multi-company eligibility
  and suspended/revoked/expired memberships deny pending explicit policy.
- Offline native SQL tests exercise non-superuser ownership, audit failure rollback,
  stale recipient/session, revoked inviter, missing ceiling, broadened target role,
  allowed delegated acceptance and replay. One embedded backend is not proof of
  independent pooled-session concurrency or Neon provider behavior.
- Exact proposed A/B SQL plus separately gated TEMP and LOGIN candidates, read-only
  verification SQL, SHA-256 manifest and offline plan/check tool. Fixed LF rules;
  no execution option, secret values or passwords. Main guards bind target/operator,
  roles, baseline journal/RLS/ACLs/provider defaults and pgcrypto capability. All role
  preparation remains NOLOGIN; LOGIN file is separately unapproved and unexecuted.

### Explicit remaining blockers and next step

DL-P1-022 crypto/timing/key custody/rotation review remains mandatory. No real keys
were generated. pgcrypto/provider behavior needs fresh read-only Neon verification.
Named provisioning/recovery operator and immutable bootstrap recipe, actual staff
role/ceiling/duration policies and multi-company eligibility remain unapproved.
No production ownership-challenge store/email delivery or provisioning DB adapter
is claimed; corresponding live onboarding cannot run. Forward Drizzle model/journal/
tracking alignment and a new guarded remote executor are required for the interval/
security additions. Do not apply the docs SQL manually or reuse the foundation runner.
PUBLIC TEMP consumer impact and login/key/password provisioning each need separate
approval. Complete real restricted-session, pool reuse/concurrent revoke/accept and
audit tests before activation. Current runtime continues to deny effective TEMP.

Review artifact: security/milestone2b-activation-package.md. Offline reproduction:
`npx --no-install tsx scripts/check-security-activation.ts --check`; no env/network.
Next bounded task: independently review this exact package and close its specific
activation gates; do not describe local fixtures as live end-to-end security.

### Milestone 2B resumed-session verification — 2026-10-28

Resumed from the existing implementation without restarting or replacing prior work.
Already present: pinned SDK invitation-gated enrollment/reset flows, proposed role
catalog/ceilings, authenticated transaction context, atomic invitation SQL/RLS package,
offline tests and the activation guide. Existing dirty/untracked work was preserved.

Completed this continuation: finished conditional sign-in status/reset navigation,
formatted the latest reset-response, email-validation and UUID-context changes, and
verified them against the current application. Inactive authentication still renders
no password form; public signup is unavailable. No environment flag activates getAuth.

Fresh verification in this continuation:

- `npm run check`: PASS (formatting, ESLint, strict TypeScript, production build).
- `npx --no-install tsx --test --test-concurrency=1 tests/database/milestone2.test.ts tests/database/milestone2b.test.ts tests/database/milestone2b-access.test.ts`:
  PASS, 11/11 offline SDK/embedded PostgreSQL security tests, no skipped tests.
- `npm run test:demo`: PASS, 3/3 synthetic demo tests.
- `CI=1 npm run test:e2e` (PowerShell: `$env:CI='1'; npm run test:e2e`):
  PASS, 14/14 desktop/mobile Chromium tests against the local production build.
- `npx --no-install tsx scripts/check-security-activation.ts --check`: PASS,
  all five candidate hashes match; executionSupported remains false.
- `npm run db:check`: PASS; existing Drizzle journal consistency only, no generation.
- `git diff --check`: PASS; Git reports line-ending conversion warnings only.
- Confirmed `.env.local`, local verification logs and browser results are ignored;
  `.env.local` is not tracked and its contents were not read or changed.

The earlier complete offline database run remains recorded in the ignored local
verification log: 45/45 PASS. The focused 11-test rerun above validates the final
authentication/security edits; the complete database suite was not rerun here.
No Neon connection, remote SQL, live user, email delivery, credentials activation,
dependency installation, commit, push or deployment occurred in this continuation.

Readiness: LOCAL/OFFLINE REVIEW PACKAGE VERIFIED; NOT READY FOR LIVE ACTIVATION.
The preceding blockers remain: production challenge/email and provisioning adapters,
approved bootstrap/operator and role policies, independent identity/key/timing review,
forward schema/journal alignment and guarded executor, fresh provider/TEMP assessment,
separate remote execution approvals and real pooled/concurrent security tests.

## Phase 1 / Milestone A — local authentication and backend security

Continued the existing implementation; preserved all pre-existing tracked/untracked
work on main. No branch change, dependency installation, commit, push or deployment.
Read approved source documents, decisions, tracker, current Auth/schema and candidate
SQL. Milestone 2C documentation was not present; no contents or approvals were invented.

### Reused and implemented

- Reused pinned Better Auth/Drizzle, Auth models, login/logout/reset, fresh principal,
  canonical catalog, typed guards, signed context, migration baseline and demo UI/tests.
- Concrete private SQL ownership challenge repository and restricted Auth adapter;
  original invite + separate emailed proof, expiry/reissue/replay protections and
  atomic challenge consumption + actual SDK user/credential creation. Fixed raw
  Drizzle timestamptz string handling discovered by the real adapter integration test.
- Restricted operator CLI/service, immutable request staging and digest-only capability,
  verified first-admin/company activation, exact idempotent retries, recovery-to-verified
  replacement, final-admin protection and atomic audit. No public registration route,
  operator/recipe seed or live user. Final-admin/recovery details remain INACTIVE policy
  candidates pending founder choice; no automatic in-place reinstatement.
- Company Admin/delegated manager invitation authoring and property-grant/invitation/
  membership revocation RPCs. Fresh company/property/role/ceiling checks, no manager
  self-target/company authority/unrelated-property mutation. Archived roles now deny
  in all relevant helpers. Pending audit disclosure and property-scoped executive
  permission escalation also deny in server-side permission logic.
- Prepared request-scoped Auth runtime, small verified runtime pool and fresh effective
  table-privilege boundary checks on every security transaction. No owner/direct URL
  fallback. Minimal HTTP session projection excludes bearer tokens, credentials and
  internal/network fields. Fixed parameterized domain RPCs only; no raw SQL API.
- `/activate`, onboarding APIs and protected self-company access API/page, strict input/
  same-origin/size/rate/session checks, generic errors, no-store and immediate fragment
  removal. Fixed activation hydration synchronization to satisfy React lint/Strict Mode.
  Actual getAuth/getOnboardingRuntime remain null, with no environment activation flag.
- Concrete SQL-backed rate-limit adapter and fail-closed trusted-address resolver
  contract; separate SECURITY_RATE_LIMIT_KEY placeholder/config validation. No trust
  in arbitrary forwarded headers and no claim that SDK process memory is sufficient.
- Four-file consolidated SQL manifest/compiler, single-transaction injected execution
  core, private custom security tracking, uncertain-commit recovery and offline tests.
  Applied foundation SQL/snapshots/journal unchanged. Revised candidate hashes replace
  old proposed hashes for review; they do not grant approval. CLI cannot execute SQL.

Changed areas: src/server/auth; src/lib/db/client.ts/security.ts; activation/Auth/access
routes and components; scripts/operator-company.ts, security-readonly.ts,
milestone-a-package.ts and lib/milestone-a-execution.ts; new/expanded database and
browser tests; candidate SQL/manifests/LF rules; .env.example, README and security/
database operational guides. Earlier unrelated dirty files were preserved.

### Fresh read-only Neon evidence

`npx --no-install tsx scripts/security-readonly.ts`: PASS, finalized baseline guard.
Target damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb; current/session operator
neondb_owner; PostgreSQL 18.6 (fd34222); TLS and read-only transaction verified.
22 foundation application/Auth tables still ENABLE/FORCE RLS, zero policies,
zero companies/Auth users. Only application role unitrally_runtime exists, NOLOGIN,
NOINHERIT/NOBYPASSRLS/no elevated attributes or role memberships. The creator ADMIN
membership held by neondb_owner retains SET=false/INHERIT=false as previously reviewed.
Same four provider/default ACL records, unchanged DB/schema grants, private
btree_gist 1.8 installed; trusted pgcrypto 1.4 available but NOT installed.
Security/crypto/onboarding schemas and new helper roles remain absent.

Catalog fingerprint (DB ACL, schemas, defaults, memberships):
`ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`.
No new remote SQL writes, grants/revokes, Package B, login/key/credential activation,
users or email delivery. Existing .env.local preserved; no credential values printed.
This verifies the existing foundation, NOT the uninstalled new Auth/security package.

### Final validation

- `npm run check`: PASS formatting, ESLint, strict TypeScript and production build.
- `npx --no-install tsx --test --test-concurrency=1 tests/database/*.test.ts tests/database/setup-environment.test.mjs`:
  PASS **66/66**, no skipped tests (233.4s final run). Actual embedded PostgreSQL SQL,
  real pinned SDK enrollment/login/reset, audit/credential rollback, role/delegation/
  revocation/tenant denials, consolidated transaction/history, uncertain commit,
  configuration/transport and pool-boundary contract tests included.
- `npm run test:demo`: PASS **3/3**.
- `$env:CI='1'; npm run test:e2e`: PASS **16/16**, desktop/mobile Chromium, 1.7m.
  Includes inactive Auth/protected route denial, invitation fragment cleanup, signup/
  registration denial and preserved existing building/demo/foundation workflows.
  These are NOT live-auth browser tests; no fixture activation bypass was added.
- `npm run db:check`: PASS, foundation journal consistency only; no schema apply.
- `npx --no-install tsx scripts/milestone-a-package.ts --check`: PASS; all SQL hashes
  and foundation hashes verified, executionSupported=false. Bundle hash:
  `998e057113a43940ba659cebff8f912973341ab390e382fb6bc8bde57f44651e`.
- Operator CLI --help through Node --conditions=react-server: PASS, no env/DB access.
- `git diff --check`: PASS; existing LF/CRLF conversion warnings only. Local env,
  verification artifacts and browser outputs remain ignored; .env.local is untracked.

Ordinary defects found and fixed: missing narrow helper property SELECT privilege,
raw Drizzle timestamp evidence, archived-role/permission parity and React hydration
lint. Regression/complete suites pass after fixes. No tests or checks remain failing.

### Approval package and exact remaining gates

Review [Milestone A activation package](security/milestone-a-activation-package.md).
SQL order/hashes are in security/milestone-a-package.json. Compiler retains every
guard and one outer transaction; postconditions run before COMMIT. Security history
is separate from the applied Drizzle foundation journal. Precommit failure rolls back;
uncertain COMMIT requires independent read-only reconciliation, never automatic retry.

Remaining founder/operational choices: named provisioning/recovery operator, immutable
first-admin recipe and final-admin policy, actual staff role/ceiling/duration and
multi-company eligibility, email sender/provider and trusted-proxy/secret custody.
Role defaults are still PROPOSED_NOT_APPROVED. No new founder approval recorded.

Remaining technical/live gates: independent DL-P1-022 crypto/timing/key-custody review;
approved provider transport/address resolver and deployment logging/rate cleanup;
forward Drizzle model/snapshot reconciliation before business-schema generation;
reviewed direct remote executor binding and exact consolidated package write approval;
separate PUBLIC TEMP/key/password/LOGIN decisions; actual restricted Neon login/
onboarding/reset, independent pooled-session and concurrent revoke/accept/audit tests.
No native PostgreSQL server tools were found in checked locations; PGlite one-backend
and concurrent caller/upsert tests do not claim real multi-backend race verification.
Current runtime/Auth privilege validation still rejects effective PUBLIC TEMP.

Readiness: substantial local Milestone A implementation and execution-review package
verified. Live authentication/security activation NOT READY pending the explicit gates.
Milestone B can proceed with bounded offline building integration preparation; first
align the forward Drizzle head. Do not claim an authenticated Neon CRUD pilot until
separate activation and real multi-session acceptance evidence are complete.
## Phase 1 / Milestone B — Building backend and UI integration (2026-10-28)

Status: local implementation and offline PostgreSQL verification. Persistent Neon
building access remains disabled; this entry records no founder policy approval.
Existing dirty/untracked Milestone A work was inspected and preserved. No branch,
index, commit, push, deployment, remote database operation or credential activation.

### Implemented and reused

- Reused the approved hierarchy tables, generated normalized identifiers, composite
  tenant foreign keys, active-unit partial unique index, lifecycle/version fields,
  canonical permission keys, fresh-session principal, signed transaction context,
  restricted connection verification and atomic audit schema. No new business table,
  business requirement, role default or package dependency was introduced.
- Added shared building query/command/record/page Zod contracts, a typed repository
  interface and validating server service in src/lib/buildings and src/server/buildings.
  UUID inputs canonicalize to lowercase; unsupported identifiers and invalid paired
  finite positive area values fail validation. Request limits are technical bounds.
- Added parameterized fixed PostgreSQL RPC transport: one verified restricted checkout,
  BEGIN, fixed search_path/timeouts, PID/xid-bound signed context, scoped result
  validation before COMMIT, safe errors and discard-on-failure. No owner/direct URL,
  automatic retries, user-supplied SQL or elevated credential fallback.
- Added validated Server Actions resolving fresh verified sessions on every request.
  Added separate /secure/buildings entry; Auth and building runtime factories remain
  deliberately inactive. A denied/inactive live request never selects a demo repository.
- Added the real repository-compatible responsive component: building/block/floor/unit
  lists/details/forms, property selector, parent selection, optional level/type/area,
  literal search, lifecycle filter, pagination, permission hints, confirmation,
  validation/error/empty/loading feedback, archive and controlled restore. A create
  keeps one UUID across review/confirmation; uncertain commits disable further submits
  until reconciliation. No dashboard/customer-data integration has been activated.
- Preserved the existing dashboard and /buildings demo. Added the explicit
  /building-integration-demo synthetic Pakistani fixture for the same new UI component.
  Demo changes reset on refresh, have no authentication/authorization authority and
  cannot become a production fallback. No localStorage or customer data used.

### Unexecuted database/security package

See [Milestone B implementation and approval gates](security/milestone-b-implementation.md)
and security/milestone-b-package.json. The candidate adds a private building helper
schema and NOLOGIN/NOINHERIT/NOBYPASSRLS owner with two private helper functions and
two runtime RPCs. Helper-only policies/minimum grants protect FORCE-RLS hierarchy
and INSERT-only atomic audit; runtime receives no raw table mutation privileges.
Private authority checks explicitly validate signed company/purpose, current verified
identity, active membership, effective non-archived scoped role and catalog version.
Malformed/NULL discriminators are rejected at SQL level, independently of Zod.
After waiting for a company lock, session/envelope expiry is checked using wall-clock
time. The helper has column-only session ID/user/expiry SELECT, never bearer-token
access or Auth mutation permissions; postconditions enforce that boundary.

Mutation rules cover creates/edits, active descendants blocking archive, mandatory
active ancestors, no cascade, normalized identifier reuse and restore conflicts,
optimistic versions and same-building parents. Populated-floor relocation is deferred
to a controlled workflow. Archive/restore uses approved explicit lifecycle keys,
including for blocks/floors; it never revives revoked/expired grants. Location editing
preserves unrelated address JSON fields. Audit includes minimized immutable before/after
field/version snapshots (location text excluded, change flag retained), so version
references have meaningful historical evidence. Audit failure rolls back the mutation.

Company advisory locks match Milestone A revocation ordering; target rows and verified
identity are locked before mutation. Concurrent callers through a size-one checkout
queue admit one normalized duplicate and one expected-version update. This is not
proof of independent PostgreSQL backends; real simultaneous lock/commit schedules
remain a live acceptance gate. Neither FORCE RLS nor existing runtime role/TEMP
validation was weakened. Package B and provider defaults are untouched.

The new manifest checker has no SQL execution/network/environment-loading path.
Original foundation SQL hashes and all four Milestone A prerequisite hashes remain
unchanged. Drizzle's original foundation journal/snapshots were not regenerated.
Because this work adds no business-table DDL, forward Drizzle head reconciliation is
still required before future business-schema generation, not silently duplicated here.

### Verification and limitations

- `npm run check`: PASS (formatting, ESLint, strict TypeScript and production build).
- Existing demo tests: 3/3 PASS.
- Desktop/mobile browser suite: 20/20 PASS, including integrated blockless floor/unit
  creation, normalized conflict feedback, archive/restore, refresh reset and inactive
  persistent-route isolation. Initial selector issues were corrected, not skipped.
- Offline `drizzle-kit check` and Milestone B hash/prerequisite check: PASS.
- Database/security tests exercise actual SQL under an embedded PostgreSQL 18.6
  non-superuser migration operator and restricted NOLOGIN runtime, plus synthetic
  fresh session/permission fixtures. Complete serial suite: 76/76 PASS. Final targeted
  Building RPC/transport suite: 12/12 PASS, including subsequently added SQL
  NULL-discriminator and expiry-during-statement-wait regressions. No skipped
  tests; no live database involved.
- `git diff --check`: PASS; existing LF/CRLF conversion warnings only. .env.local,
  node_modules, .next and browser outputs remain ignored; no environment values exposed.

No fresh Neon connection was made in this milestone. Nothing here proves live
Neon login, production RLS activation, independent multi-backend races, email delivery
or a persistent authenticated customer workflow. Remaining activation gates: independent
review and explicit approval of Milestone A plus this additional security candidate;
guarded remote executor/tracking/postconditions for the new package; founder-approved
operator/admin/staff recipes and actual scoped grants; identity/key-custody review;
separate PUBLIC TEMP and restricted credential decisions; live role/transport/RLS,
revoke-vs-write, archive-vs-create, concurrent uniqueness and audit acceptance evidence.

Milestone C readiness: bounded local/offline integration can continue against these
contracts. Live pilot / Phase 1 exit is not ready until those activation gates pass.
Next task: independently review and consolidate the activation package and forward
tracking plan, then obtain explicit remote-execution approval; do not activate it
implicitly as part of subsequent feature work.

## Phase 1 / Milestone C — resumed local completion, 2026-10-29

Scope: staff access management, scoped assignments and role-aware physical-inventory
dashboards. Implementation evidence only; no new policy approval or live activation.

### Work already present when this session resumed

- Shared strict staff/dashboard contracts, typed server-only services, restricted
  PostgreSQL RPC transport and fresh-session Server Actions. Live runtime remains
  null and cannot fall back to owner credentials or synthetic records.
- Staff directory/details, explicit property assignments/removal, membership
  suspension/resume/revocation, invitations/resend/cancellation, confirmation,
  validation, loading/error/empty states and optimistic version checks.
- Delegated manager exact-target lookup, current role/permission ceilings, anti-self-
  escalation and cross-company/property denial. No broad manager staff directory.
- Executive/property dashboards with distinct authorized active buildings and units,
  property selection and scoped building/unit drill-downs. Unauthorized unit metrics
  are omitted as null, never fabricated zero. No occupancy or financial metrics.
- Isolated synthetic Pakistani fixtures at /staff-demo and /operations-demo. Demo
  edits reset on refresh/persona change; no persistence, login or email delivery.
- Separate proposed C SQL, hash-pinned manifest/checker, encrypted transactional
  invitation outbox staging, offline PostgreSQL/security tests and desktop/mobile
  browser workflows. Existing A/B implementation and foundation SQL were reused.

### Work completed in this resumed session

- Reconciled existing code/tests and A/B/C implementation notes without restarting
  or replacing completed functionality.
- Hardened dashboard refresh presentation: old counts are hidden while a request
  is pending; failed/denied refreshes clear previously returned property choices.
- Fixed outstanding README formatting and completed this missing tracker record.
- Re-ran application, demo, offline security, package consistency and browser checks.

### Fresh verification evidence

- `npm run check`: PASS (formatting, ESLint with zero warnings, strict TypeScript
  and production build). Initial README-only formatting failure was corrected before
  the successful complete run; final edited-file formatting check also passed.
- `npx tsx --test --test-concurrency=1 tests/database/*.test.ts tests/database/setup-environment.test.mjs`:
  90/90 PASS, zero skipped. Actual A/B/C SQL exercised in embedded PostgreSQL 18.6;
  C includes cross-company/property denial, scoped counts and archived ancestors,
  ceilings/self-escalation, stale assignments, invitation replay, encrypted outbox,
  immediate suspension/revocation, final-admin protection and atomic audit rollback.
- `npm run test:demo`: 3/3 PASS.
- PowerShell `$env:CI='1'; npm run test:e2e`: 26/26 PASS on desktop/mobile, including
  six C cases and preserved authentication/building/foundation workflows.
- `npm run db:check` and A/B/C package checker scripts: PASS. C SQL SHA-256 remains
  `9785f9a9ac3759fc9ef76fc1cbbaa8fad6f21afd77fbb44bb81d5d116dc12c40`.
- `git diff --check`: PASS; LF/CRLF conversion warnings only. Local environment,
  dependencies, build and test outputs remain ignored; `.env.local` is not tracked.
- No claim of independent multi-backend race validation: current embedded concurrent
  callers serialize on a size-one checkout. Live acceptance remains a separate gate.

### Database/security impact and activation dependencies

No Neon connection, SQL execution, credential activation, real user, email, Package B,
commit, push or deployment occurred. Applied foundation migrations and the A/B/C SQL
hashes were not changed during this resumed session. C remains an unexecuted candidate.
See security/milestone-c-staff-dashboard.md for exact objects and recovery requirements.

Live activation still requires independent A/B/C review, explicit execution approval,
guarded forward execution/tracking and schema-snapshot reconciliation; approved
restricted credentials, identity/key custody and PUBLIC TEMP resolution; real Auth
composition; encrypted outbox key rotation and a reviewed delivery worker/provider;
and live negative RLS, pool isolation and independent multi-backend race evidence.
Founder policy gates remain: actual role defaults/delegation ceilings, grant-duration
containment and transitive revocation, final-admin/recovery authority, invitation and
session operational values, multi-company staff eligibility and audit audience/retention.
No pending decision is treated as approved and no role-title defaults are activated.

Milestone D may continue as bounded local work against these contracts after its
scope is approved. Live pilot and Phase 1 end-to-end acceptance remain blocked by
the activation dependencies above. Next task: review one consolidated A/B/C activation
and delivery package, resolve explicit policy gates, then request separate execution
approval. Do not implicitly activate security candidates during feature development.

## Phase 1 / Milestone D — local integration and activation preparation, 2026-10-29

Implemented local preparation; NOT live Phase 1 completion. Preserved the existing
dirty A/B/C worktree and all approved requirements/statuses. No new dependency.

- Reused existing Better Auth login/logout/reset/verified invitation enrollment,
  provisioning/recovery, scoped staff services, Building CRUD/archive/restore,
  dashboard queries, atomic audit and RLS candidates. No module was rebuilt.
- Added `src/server/activation/operations.ts`: shared building/staff/dashboard
  composition with fresh session resolution on every call, strict input/evidence,
  company-bound outbox dependency and existing guarded RPC adapters. No cached actor,
  privileged credential fallback or demo fallback.
- Added server-only prepared application composition joining existing restricted Auth,
  onboarding and operations. It opens no connection on construction, is not imported
  by routes and does not replace the four null-returning activation interlocks.
- Added provider-neutral encrypted invitation delivery: existing GCM/AAD envelope,
  recorded key ID, trusted current-intent recipient/authority, digest/expiry checks,
  stable provider idempotency key and suppressed/unknown outcomes. No sender, live
  worker, database lease/claim/ack RPC, worker credentials or provider was activated.
  Independent restricted worker integration is still required before real delivery.
- Added one offline A/B/C plan/compiler reusing exact six existing candidates and
  manifests, verifying ordered prerequisites and original foundation hashes. Single
  READ COMMITTED BEGIN, no COMMIT or network/execution CLI. Reuses A tracking table
  for B/C/combined history rows in the same transaction; no original journal edits.
- Added consolidated plan in security/phase1-live-activation-plan.md with exact scope,
  hashes, operator sequence, policy/key/mail/TEMP gates, acceptance and recovery.
  README/local database guide link to it; no duplicate candidate SQL was generated.
- CI now runs serial offline security/database tests, demo tests, Drizzle consistency
  and consolidated activation checks alongside existing application/browser checks.

Fresh read-only Neon verification: FOUNDATION_BASELINE_PASS, approved project
damp-sun-42828904 / branch br-solitary-dawn-b400xlnv / neondb, operator/session
neondb_owner, PostgreSQL 18.6 (fd34222), TLS verified, transaction read_only=on.
22 FORCE-RLS foundation tables; zero policies, companies or Auth users; restricted
NOLOGIN/NOINHERIT/NOBYPASSRLS runtime; same provider/default/ACL fingerprint
`ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83`.
btree_gist 1.8 installed; trusted pgcrypto 1.4 available/uninstalled. No remote writes.

New offline tests exercise the actual complete assembly under a non-superuser
operator with transactional rollback/retry after confirmed rollback, preserved
foundation history, closed roles and forced RLS; composition fresh-session/invalid
request denial; GCM decryption and retained-key binding; tampered/wrong-scope/key/
digest/expired/revoked intent denial and redacted ambiguous provider outcomes.
Initial embedded-fixture missing Neon metadata and strict indexed-access errors
were corrected locally; no database/security guard was relaxed to pass.

Validation:

- `npm run check`: PASS (formatting, zero-warning ESLint, strict TypeScript and
  production build); final documentation formatting check also PASS.
- Serial offline database/security suite: 96/96 PASS, zero skipped.
- `npm run test:demo`: 3/3 PASS.
- PowerShell `$env:CI='1'; npm run test:e2e`: 26/26 desktop/mobile PASS.
- `npm run db:check`, `npm run activation:check`, `git diff --check`: PASS.
- `.env.local` remains ignored/untracked; dependencies/build/browser outputs ignored.
  No credentials printed. No new environment variables or dependencies installed.
- Native postgres/initdb/pg_ctl unavailable on PATH: no independent multi-backend
  or live authenticated Neon acceptance was performed. CI configuration was updated;
  hosted GitHub Actions has not run in this task.

Remaining gates: independent crypto/SQL and combined executor/postcondition review;
forward Drizzle model/snapshot reconciliation; real independent multi-backend races;
founder role/default/ceiling/temporal delegation and final-admin/operator policies;
PUBLIC TEMP disposition; separate restricted credentials, signing/encryption key
custody/rotation, sender and trusted-proxy approvals; restricted delivery worker
lease/current-intent/ack integration; and live synthetic Auth/RLS/workflow acceptance.
No approval rows, users, business data, keys or credentials were provisioned. No
Package B, commit/push/deployment. Final readiness is NOT READY for live activation
until these gates are resolved. Next task: review the single consolidated plan and
resolve its specific policy/security gates before authorizing any remote change.

## Phase 1 / Milestone E — final executable preparation, 2026-10-29

Status: local implementation and reviewed-candidate preparation; NOT live activation.
No founder decision/status was changed. Existing dirty A/B/C/D work was preserved.

Implemented:

- Restricted invitation worker: claim/current-intent/finish RPC adapter, strict fresh
  mail connection role/TLS/table/function checks, inactive configuration, stable
  provider idempotency and no automatic uncertain retry. New forward-only E SQL
  creates unitrally_mail_runtime NOLOGIN and three fixed-path staff-owned functions;
  adds lease/status columns, owner UPDATE policy and exact RPC EXECUTE only. No raw
  worker outbox/Auth data access. SQL rechecks stored inviter/roles/delegation using
  the acceptance guards. Expired leases never automatically requeue.
- Inactive Resend API transport candidate using injected/mocked fetch, fixed HTTPS,
  timeout/no redirects, validated submission response and redacted errors. Actual
  provider/sender remains pending. No live requests/emails or credentials created.
- Delivery keyring validation: unique IDs/material, explicit validity windows,
  separate context/limiter/Auth/outbox secrets, active ID and retained-key lookup;
  no absent-key fallback. Optional worker/keyring names added as commented examples.
- Runtime/Auth configuration now rejects different pooled endpoints/databases.
  Prepared worker uses a separate exact mail role and cannot use owner/Auth URLs.
- Forward Drizzle model contains activation-owned invitation interval columns/check.
  Separate activation-head snapshot and offline reconciliation API verify exactly
  those three changes; original SQL/snapshots/journal remain unchanged. db:generate
  now produces forward-only, non-overwriting candidates and reports no changes.
- Final assembly appends E to unchanged six A/B/C candidates in one transaction,
  with five private tracking rows. Exact execution source manifest and unapproved
  approval template pin SQL/bundle/operator implementation. --execute was NOT run.
- Guarded operator core/CLI: direct TLS/operator/target, original history, baseline,
  zero records/policies, full inventory and role checks before writes; final foundation
  locks and recheck inside write transaction; all candidate gates; combined table,
  role/function/ACL/history/provider checks before one COMMIT. Lost COMMIT is UNKNOWN;
  independent SELECT-only reconciliation never retries. Example remains unapproved.
- Local independent-backend infrastructure rejects same-PID pools and remote targets;
  optional native PostgreSQL 18 duplicate-key probe is restricted to a confirmed
  disposable loopback database. It does not claim full application concurrency proof.
- Existing consolidated guide updated with the single founder approval matrix,
  exact sequence, hashes, key/credential/worker setup, acceptance and recovery.
  README/local guide/CI updated. No dependencies installed.

Fresh SELECT-only Neon evidence: approved damp-sun-42828904 / br-solitary-dawn-b400xlnv
/ neondb; current/session neondb_owner; PostgreSQL 18.6; verified TLS/read_only=on;
22 FORCE-RLS tables, original two migration hashes, zero policies/application records,
restricted NOLOGIN/NOBYPASSRLS runtime, unchanged provider/default/ACL fingerprint
ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83.
New --reconcile command independently returned FOUNDATION_BASELINE. No remote writes.

Validation so far: full serial suite 103/103 PASS, plus final targeted 11/11 PASS
including the additional actual-executor lost-COMMIT test (104 unique database/security
tests covered across runs). Actual embedded PostgreSQL tests verify non-superuser
installation, worker claim/token matching, revoked inviter suppression, raw table
denial, final postconditions and uncertain-commit reconciliation. Provider/identity
metadata is synthetic only where embedded postgres differs from Neon; all DDL/catalog/
ACL checks run. Initial fixture/order/catalog/TypeScript/format errors were corrected
without relaxing security guards. App format/lint/types/build, original Drizzle check,
forward reconciliation, demo 3/3 and frozen operator integrity checks PASS.
Desktop/mobile browser suite: 26/26 PASS; final documentation formatting and
git diff --check PASS (LF/CRLF warnings only). Final key-separation tests also reject
reuse of a hex-encoded Auth secret, not just identical decoded key bytes.

Frozen identities: worker SQL
8c678bf72a134b21ffbd30c6e6f664fc49eba37fef859866f0106d7ae38017d2;
combined bundle da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae;
assembled SQL e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348;
operator manifest ff9f0184df6ab9fc35db00ef74855d2bc790f444c2308337d7e5d5bba7d6359f.
All six earlier A/B/C candidate hashes and original foundation journal remain unchanged.

No native postgres/initdb/pg_ctl or confirmed disposable local native URL was available:
real multi-session probe and full revoke/write/archive/invitation/worker contention
acceptance remain NOT RUN. No hosted CI, live Auth/user/company/worker/email or
credential activation, Package B, commit/push/deployment occurred. Live access remains
code-interlocked. The scan found no high-confidence secret patterns in non-ignored
application/docs; .env.local remains ignored/untracked and values were not printed.

Remaining: actual founder identities/admin recipe/role ceilings and temporal policies;
sender/provider and session/invitation settings; secret custodian/store/rotation;
PUBLIC TEMP decision and separate restricted credential activation; independent
DL-P1-022 crypto/timing and new E SQL review; real multi-backend rehearsal and live
synthetic acceptance. Operator/recipe/key/credential setup needs explicit approved
values and separate write authorization; this package does not invent approval rows.
Final verdict remains NOT READY for full live application activation. Next task:
resolve the single approval matrix and complete the independent security/native
rehearsal gates, then authorize the exact frozen package separately.

## Final Phase 1 founder decision sheet — 2026-10-29

No policy approved, SQL changed, credentials activated or remote SQL executed.
Continued from Milestone E without restarting or duplicating implementation.

- Added PHASE_1_FOUNDER_APPROVAL.md as the single founder-facing approval matrix:
  pending owner/operational choices, least-privilege recommendations, alternatives,
  exact effects and bounded activation gates, plus a definitive first-activation
  checklist. Includes P01–P12/remaining provider and identity decisions, while keeping
  resident/attachment/financial/legal/branding choices deferred from P1 where relevant.
- Replaced the technical activation guide's duplicate matrix/checklist with links
  to that sheet. Existing package, seven SQL hashes, approval example, execution
  manifest, forward head and all four live composition interlocks remain unchanged.
- Added four offline security regressions: WebCrypto verifies production HMAC and
  rejects mutation of all twelve context fields; independently authenticates GCM
  envelope/AAD and rejects changed nonce/tag/scope; cached active key expiry/clock
  rollback; frozen SQL full-byte comparison structure without early mismatch return.
- Fixed ordinary keyring expiry defect: activeKey now rechecks its validity window
  on every call, matching lookup denial after expiry. Previously a cached ring could
  issue encryption material after expiry. This application-only correction changes
  no frozen execution source or SQL and does not activate key provisioning.

Validation: npm run test:db-config full serial offline suite 108/108 PASS, zero
skipped; four new crypto tests also passed independently. Actual embedded PG18.6
role/RLS, cross-company/property, revoked access, audit rollback, invitation replay,
worker and uncertain-commit tests passed. The size-one pool test proves context
separation under queued callers, not native independent scheduling. WebCrypto is a
separate API oracle and may share OpenSSL; no independent-person audit or constant-
time certification is claimed. Final npm run check PASS (formatting, zero-warning
ESLint, strict TypeScript and production build); operator/source integrity,
activation SQL hashes, forward Drizzle head, document formatting and Git whitespace
checks PASS. No browser tests were rerun: no UI or active route wiring changed.

Native postgres/initdb/pg_ctl unavailable on PATH; no confirmed disposable local
native target was configured or used. No packages were installed and no remote
connection was substituted. Real multi-backend revoke/write, archive/child,
invitation and worker contention remain NOT RUN and must precede full activation.

Genuine gates: founder/operator names, first-admin recipe/recipient, real scoped
roles/ceilings and temporal policy, mail/session/reset/abuse settings, key custodian/
store/rotation, PUBLIC TEMP consumer inventory/disposition, separate restricted login
and exact SQL execution authorization. A finite-only/contained/cascading delegation
alternative or inviter quota needs corresponding targeted guard changes after the
owner chooses it; the sheet does not pretend those alternatives are implemented.
Independent DL-P1-022 crypto/timing and E SQL review, native multi-backend rehearsal
and controlled live synthetic acceptance remain technical gates, not founder votes.
Audit disclosure/retention, business field catalogs/timezone and environment/pilot
choices block only their affected operations; later features remain deferred.

No live users, emails, RLS bypass, Package B, Git mutations or deployment. Existing
uncommitted work preserved. Verdict: NOT READY for full live application activation.
Next task: founder resolves the applicable rows in the one decision sheet; prepare
native rehearsal and independent security review, then obtain separate exact-package
write authorization. Approval of policies is never implicit permission to execute.

## Final approval/security readiness re-verification — 2026-10-29

Read the existing founder sheet, final technical plan, Decision Log and tracker;
no duplicate approval document, source/SQL change or policy approval was made.
Fresh npm run test:db-config: 108/108 PASS, zero failed/skipped. Covers HMAC/GCM
tampering, key separation/validity/retained IDs, forced RLS and role boundaries,
revocation, queued pool isolation, atomic audit and uncertain-commit recovery.
Frozen operator --check, activation:check, db:reconcile and git diff --check PASS.
All seven SQL hashes, execution manifest and four null-returning live factories
remain unchanged. No fresh browser/build run: no application code changed.

Native tools absent on PATH and standard PostgreSQL installation directory absent;
native test URL and disposable confirmation are both unconfigured (values not
printed). No native multi-backend test or remote SQL/connection was attempted.
No dependencies installed, credentials activated, users/emails created, Package B,
Git mutations or deployment. Independent human review remains required for the
PL/pgSQL MAC comparison timing/residual threat model, signing/key custody and the
SECURITY DEFINER/ownership/ACL trust boundaries. Native independent-backend races
remain unproven; automated tests cannot waive these existing review gates.

Result: integrity checks pass, but existing checklist prerequisites for explicit
write authorization remain unmet. First future write is only the existing guarded
execute-activation --execute --approval-file operation after technical gates,
fresh target/baseline/recovery evidence and exact package approval. It installs
NOLOGIN infrastructure; onboarding policies, TEMP, credentials, keys, recipes,
mail and live synthetic acceptance are separately bounded later gates.

## Final Phase 1 security gates and approval consolidation — 2026-10-29

Implemented only local review/test preparation; no founder approval or remote
state changed. Existing implementation and dirty Git work were preserved.

- Updated the existing PHASE_1_FOUNDER_APPROVAL.md with F01–F18 classification:
  existing confirmed mechanisms, explicit policy choices, named operational
  identities/configuration, and separately authorized writes. All pending rows
  remain pending; technical T01–T04 remain distinct from business votes.
- Added security/phase1-independent-review.md as a focused qualified-reviewer
  handoff, not another approval/SQL package. It identifies PL/pgSQL timing residual
  risks, signer/key lifecycle, definer ownership/search paths/effective ACLs,
  inheritance/TEMP, pooled context, replay and revocation/concurrency questions.
  No independent human assessment or constant-time certification was performed.
- Added scripts/rehearse-security-concurrency.ts and its synthetic test fixture.
  `npx tsx scripts/rehearse-security-concurrency.ts --check` passed offline, checking
  existing package hashes and six scenario names. `--run` requires an existing
  isolated empty loopback PostgreSQL 18 cluster/database unitrally_native_test,
  fixture-superuser URL in UNITRALLY_NATIVE_TEST_URL and explicit
  UNITRALLY_NATIVE_TEST_CONFIRMATION=unitrally-native-disposable. It rejects
  existing roles/objects/schemas, proves distinct backend PIDs, establishes both
  transactions before competing RPCs and checks expected rejection SQLSTATEs.
  Scenarios cover invitation replay, overlapping scoped grants, a committed
  revocation ahead of an observed blocked write, normalized duplicate units,
  audit-failure rollback and cross-backend/reused-backend context denial.
  All fixture state is retained; no reset/drop/automatic retry exists.
- Native execution NOT RUN: postgres/initdb/pg_ctl absent from PATH, standard
  PostgreSQL installation directory absent, native test URL unconfigured. The
  exact executable and prerequisite are documented; no Docker/install/Neon fallback.
  Embedded fixture installation and negative runtime ACL tests passed. SET ROLE
  local fixtures do not prove real restricted LOGIN/TEMP/TLS isolation; worker
  lease and archive/child backend races remain separate acceptance cases.

Fresh validation:

- `npm run check`: formatting, ESLint, strict TypeScript and production build PASS.
  Targeted formatting/ESLint checks also passed after final rehearsal edits.
- `npm run test:db-config`: **110/110 PASS**, including real embedded SQL/ACL/RLS,
  WebCrypto HMAC/AES-GCM tampering, key separation/rotation/expiry, invitation replay,
  fresh revocation, audit rollback, pooled transaction contracts, actual assembled
  executor postconditions and lost-COMMIT read-only reconciliation. These are
  offline/embedded results, not distinct native backend or human-review evidence.
- `npm run test:demo`: **3/3 PASS**.
- Initial `npm run test:e2e` could not start another Next dev server (existing
  project process PID 33760). It was left untouched. Reran using process-local
  CI=1 and the existing production-server configuration: **26/26 PASS** desktop/mobile.
- `npm run activation:check`, `npx tsx scripts/execute-activation.ts --check`, and
  `npm run db:reconcile`: PASS; seven SQL inputs, operator implementation and
  forward snapshot remain frozen. Bundle da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae;
  assembled SQL e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348;
  operator ff9f0184df6ab9fc35db00ef74855d2bc790f444c2308337d7e5d5bba7d6359f.
- `git diff --check`: PASS, existing CRLF conversion warnings only. Reviewed new
  fixtures/scripts/docs: synthetic identities and test-only key material, no real
  credentials. `.env.local` remains ignored and untracked; no environment values
  displayed. No new dependencies, schema candidates or manifest rewrites.

Remaining hard gates: qualified independent crypto/PostgreSQL review (T01), actual
isolated native races (T02), fresh SELECT-only target/ACL/recovery evidence at the
future execution boundary (T03/T04), then exact separate installation authorization
F14. Live use additionally needs applicable F01–F13/F15–F17 choices and named
operators/recipients, TEMP consumer decision, restricted credentials, secret custody,
approved role recipes, email sender/configuration and controlled synthetic acceptance.
F18 remains deferred while absent. Do not infer policy approval from existing code.

Next potential remote write, **not authorized or run here**: existing
`npx tsx scripts/execute-activation.ts --execute --approval-file <approved-record-path>`
only after those installation gates. Preserve the existing one-transaction
NOLOGIN-only installation, postconditions and no-retry uncertain-commit recovery.
Readiness: **NOT READY for separate execution approval yet**; frozen package
integrity passes, but independent assurance and native evidence remain missing.
No Neon connection/query/write, A/B/C execution, Package B, credential activation,
live users/email, Git mutation or deployment occurred in this task.

## Development activation and composed end-to-end integration — 2026-10-29

Latest founder instruction explicitly distinguishes synthetic disposable-development
acceptance from production/pilot prerequisites. It authorizes local changes and
SELECT-only Neon verification, not security installation, credentials, keys,
accounts/data or Package B. No existing F01–F18 decision was marked approved.

Already complete and reused: Better Auth invitation-only enrollment/session/reset,
signed transaction/RLS helpers, guarded provisioning/recovery, restricted connection
validation, Building/Staff/Dashboard services, encrypted outbox/worker, frozen
seven-file installation and recovery tooling. No completed feature was restarted.

New local implementation:

- src/server/development/email-sink.ts: explicitly injected synthetic-only memory
  sink, no provider/network/filesystem/logging/public inbox, same-origin HTTPS
  security links, only @example.invalid recipients, 100-message cap, 15-minute
  expiry and consume-on-read. Production delivery/read/construction fail closed;
  invalid origin/link errors do not expose supplied capabilities. No environment
  switch installs it into real routes or substitutes it for a real provider.
- tests/database/development-integration.test.ts: one real embedded PostgreSQL
  fixture composes actual Better Auth, verified ownership consumption/enrollment,
  cookie login/session resolution, operator-controlled idempotent company staging
  and first-admin activation, optional-block/mandatory-floor/unit services, stored
  reads after repository reconstruction, normalized duplicate rejection, encrypted
  invitation staging plus actual restricted worker delivery to the local sink,
  invitation acceptance/replay denial, scoped manager access, foreign-company/property
  denial, accurate executive/property counts, immediate suspension/revocation and
  atomic audit-failure rollback. Auth/runtime/mail operations use their restricted
  current roles; privileged access is limited to synthetic test fixture setup and
  evidence/fault injection. This SET ROLE harness is not a restricted LOGIN/TLS test.
- Explicit temporary test recipe: operator/admin/manager .invalid identities;
  one-hour operator/recipe/grants, admin five-plus-eleven existing proposed keys,
  six-key property manager with no implicit delegation, 30-minute invitation,
  one-hour Auth session/five-minute update. These are isolated fixtures, not actual
  founder policy approvals or a remote seed script.
- Updated README, existing founder sheet and consolidated activation plan with
  readiness levels, exact test commands, configuration evidence and one bounded
  next write request. No duplicate approval document, SQL or manifest was generated.

Fresh live verification, **read-only only**:

`npx tsx scripts/security-readonly.ts` returned FOUNDATION_BASELINE_PASS. Verified
TLS, database neondb, project damp-sun-42828904, branch br-solitary-dawn-b400xlnv,
operator/session neondb_owner, PostgreSQL 18.6 (fd34222), read_only=on, 22 tables
all FORCE RLS, zero policies/companies/Auth users, original foundation history,
runtime NOLOGIN/NOINHERIT/NOBYPASSRLS, btree_gist 1.8 installed, pgcrypto 1.4
available but not installed. Provider/default ACL fingerprint remains
ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83.

Local configuration status only: .env.local exists, ignored and untracked.
DATABASE_URL/DATABASE_URL_DIRECT are populated; pooled DATABASE_URL does not name
unitrally_runtime, so it is unsuitable for business CRUD. Missing activation names:
DATABASE_URL_AUTH, DATABASE_URL_MAIL, BETTER_AUTH_SECRET, BETTER_AUTH_URL,
UNITRALLY_CONTEXT_KEY_ID, UNITRALLY_CONTEXT_KEY, SECURITY_RATE_LIMIT_KEY,
UNITRALLY_DELIVERY_KEYRING. Values were neither printed nor overwritten, no
credentials/keys generated or activated, and runtime/Auth never falls back to owner.

Validation:

- `npm run test:db-config`: **112/112 PASS** (offline/embedded PostgreSQL, including
  composed development flow). Final malformed-link redaction hardening additionally
  reran the composed test file: **2/2 PASS**.
- `npm run check`: formatting, ESLint, strict TypeScript and production build PASS,
  repeated successfully after final sink hardening.
- `npm run test:demo`: **3/3 PASS**.
- Process-local CI=1 `npm run test:e2e`: **26/26 PASS** desktop/mobile against the
  production build, preserving the existing local dev server. Browser evidence
  covers demos and inactive live interlocks, not real Neon login/browser persistence.
- `npm run activation:check`, `npx tsx scripts/execute-activation.ts --check`,
  `npm run db:reconcile`, native rehearsal `--check` and Git whitespace checks PASS.
  No original foundation journal, frozen SQL/operator hash or interlock changed.
  Bundle da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae;
  SQL e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348;
  operator ff9f0184df6ab9fc35db00ef74855d2bc790f444c2308337d7e5d5bba7d6359f.

Actual native multi-backend rehearsal remains NOT RUN: no isolated local PostgreSQL
target is available. Embedded queued callers/repository reconstruction do not prove
native races, cross-process persistence or browser-refresh acceptance. Full native
and restricted-session acceptance must be executed once a suitable target and
exact synthetic-write/credential scope are authorized; no Neon write substitutes
for that missing approval now.

Readiness: composed local development implementation passes. **Prepared to request
the bounded NOLOGIN security-installation approval**, subject to a fresh execution
preflight and existing guarded postconditions; real Neon development login/CRUD
are NOT functional yet. This development-only segmentation supersedes the earlier
blanket full-live readiness verdict, not pending policies or DL-P1-022 approval.

Single next request: authorize only the unchanged seven-file installation with the
above exact target/bundle/SQL/operator hashes, trusted pgcrypto/private helpers,
30 forced-RLS tables/eight NOLOGIN roles and activation tracking. Preserve provider
defaults/original journal/PUBLIC TEMP. One guarded transaction, read-only independent
reconciliation afterward; rollback on confirmed failure, no automatic retry on
uncertain COMMIT. No passwords/keys/recipes/users/data, Package B, emails or deployment.

Shortest remaining development path: exact security-install approval -> guarded
installation/reconciliation -> separately scoped TEMP resolution, restricted
credentials/ephemeral keys/synthetic recipe-account authorization -> explicit
prepared composition binding -> actual Neon independent-session and browser
acceptance for all ten founder scenarios. Owner credentials remain operator-only.

Production/pilot-only gates may remain deferred: actual operator/recovery identities
and policy recipes, external sender/provider/domain, production custody/rotation,
qualified independent human review, backups/retention/incident ownership and
deployment/customer-data approvals. None can be inferred from synthetic tests;
effective RLS, verified restricted transport, revocation and atomic audit remain
mandatory for development. No A/B/C SQL execution, Package B, live accounts/data,
external email, commit, push or deployment occurred.

## Approved development NOLOGIN security installation — 2026-10-29

**Execution PASS — COMMITTED; independently reconciled MATCHING_INSTALLATION.**
Authorization source: founder's explicit “Execute Approved Development Security
Installation” instruction, limited to the frozen seven-file package on
damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb. This is installation-only
authorization, not approval of remaining role policies, credentials, keys, accounts,
synthetic records, Package B, application activation or deployment.

Exact approved and independently calculated integrity values:

- Bundle SHA-256: da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae
- Assembled SQL SHA-256: e3ceef8bf038f2d7e62c9a7066cdc02f0329203a721753eb75e1112600a72348
- Operator manifest/source SHA-256: ff9f0184df6ab9fc35db00ef74855d2bc790f444c2308337d7e5d5bba7d6359f

All seven constituent hashes and the pinned transitive executor sources matched.
Source manifests, candidates, compiler and executor were not edited or rehashed.
Prepared a non-secret APPROVED operator record from this explicit instruction in
ignored .unitrally/phase1-approved-installation.json, without changing the example
or any unrelated founder decision. The large pre-existing dirty worktree remains.

Fresh preflight: existing security-readonly.ts returned FOUNDATION_BASELINE_PASS;
the frozen executor's separate SELECT-only --reconcile returned FOUNDATION_BASELINE.
Independent read-only evidence at **2026-10-29T14:13:02.966Z** confirmed exact project,
branch/database/operator/session identity, verified TLS, PostgreSQL 18.6, original
two-entry foundation journal, 22 forced-RLS tables with no records or policies,
only the safe NOLOGIN runtime role, original memberships/schema/default ACLs, and
baseline fingerprint ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83.
PUBLIC TEMP was true; btree_gist 1.8 was installed and pgcrypto 1.4 available/trusted.
No preflight mismatch was found.

Executed **once**, through the unchanged reviewed command:

```powershell
npx tsx scripts/execute-activation.ts --execute --approval-file .unitrally/phase1-approved-installation.json
```

The executor repeated read-only baseline checks, then used its reviewed single
READ COMMITTED write transaction, foundation locks, final baseline rechecks, seven
candidate guards, combined postconditions and provider-before/after comparison
before one COMMIT. Result: COMMITTED with the approved bundle hash. No execution
retry, recovery write, reset, drop or alternative SQL runner was used.

Independent committed-state verification used new direct read-only connections:

- Frozen `execute-activation.ts --reconcile`: **MATCHING_INSTALLATION**.
- Additional SELECT-only evidence at **2026-10-29T14:14:33.234Z**:
  **INDEPENDENT_INSTALLATION_EVIDENCE_PASS**; exact target identity unchanged.
- **30 protected tables**, all ENABLE/FORCE RLS: existing 22 plus
  drizzle.security_activation_batches; unitrally_security.context_keys;
  unitrally_onboarding.recipes/operators/intents/ownership_challenges/request_limits;
  unitrally_staff.invitation_outbox. Every original application/Auth table remains
  empty, including companies, Auth users, permissions, provisioning and audit records.
- Installed private security/crypto/onboarding/buildings/staff schemas; trusted
  pgcrypto **1.4** in unitrally_crypto. Existing btree_gist **1.8** unchanged in
  unitrally_extensions.
- **Eight restricted roles**, all NOLOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS,
  NOCREATEROLE, NOCREATEDB and NOREPLICATION: unitrally_runtime,
  unitrally_auth_runtime, unitrally_policy_owner, unitrally_access_owner,
  unitrally_onboarding_owner, unitrally_building_owner, unitrally_staff_owner and
  unitrally_mail_runtime. No outgoing memberships for these restricted roles.
- **16 security, 4 building and 10 staff functions**; independently verified
  SECURITY DEFINER/fixed search-path boundaries and expected building/staff owners.
  **Zero PUBLIC application policies and zero PUBLIC EXECUTE on application
  security/building/staff functions**. Approved internal helper/Auth/RLS policies
  and scoped RPC grants are installed; no anonymous/public user access was enabled.
- Runtime data-boundary, Auth-private-table boundary and mail raw-table denial
  checks all passed. Runtime hierarchy SELECT is RLS-protected; business writes
  require reviewed RPC authorization/audit. Empty signing/recipe/operator setup
  was not populated by this installation; no keys or credentials were activated.
- **Five exact custom activation rows**: PHASE1_MILESTONE_A,
  PHASE1_MILESTONE_B, PHASE1_MILESTONE_C, PHASE1_MILESTONE_E_WORKER and
  PHASE1_FINAL_ACTIVATION, each binding the expected content hash, target and original
  foundation hashes. Original Drizzle journal hashes/timestamps are unchanged.
- Neon/provider role attributes and all non-UnitRally default privileges compare
  exactly to the independently captured pre-install evidence. Expected application
  schema/role ACL additions are confined to the reviewed package. **PUBLIC TEMP
  remains true**; Package B was not executed.

Non-secret approval and before/after evidence, plus the SELECT-only diagnostic
helper, are retained under ignored .unitrally/. No connection strings, passwords,
MAC/encryption keys, user tokens or credentials were printed or written to tracker.
No unexpected committed-state difference was found. This confirms installed
security structure, not authenticated user-level acceptance or independent human
security review.

Remaining development prerequisites: separately approved PUBLIC TEMP resolution;
restricted runtime/Auth/mail credentials and verified TLS/privileges; ephemeral
development signing/outbox/limiter/Auth keys and custody; explicit synthetic-only
operator/recipe/user/data scope; prepared application/worker composition binding;
real independent-backend revocation/uniqueness/pool tests and browser persistence,
staff/invitation/dashboard acceptance. Current live interlocks remain disabled;
owner credentials must never be used for business CRUD. Helper owners stay NOLOGIN.

**Readiness:** security installation is complete. Ready for the next separately
scoped restricted-credential/synthetic-acceptance preparation; NOT yet authorized
or ready to enable credentials or claim real development login/CRUD. Do not replay
the installation: future checks must use read-only --reconcile, not the old
foundation-only preflight expecting zero security objects. No accounts/business
records/seeds/emails, Package B, provider-role changes, Git commit/push or deployment.

## Milestone F local preparation — 2026-10-29

Recovered existing implementation without replaying the successful seven-file
installation. Fresh read-only Neon reconciliation returned MATCHING_INSTALLATION
for damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb, PostgreSQL 18.6:
30 forced-RLS tables, eight restricted NOLOGIN roles, five activation rows and
unchanged original two Drizzle entries. Application/Auth tables and key setup were
empty. Provider/default ACL inventory preserved. PUBLIC TEMP remains enabled.

Completed server-only development composition, exact-target checks on restricted
runtime/Auth/mail checkout, reusable persistent route adapters, encrypted outbox
worker composition, synthetic local email sink and operator-only inbox endpoint.
Added lease/loopback HTTPS/key separation validation; central binding remains null.
Existing Auth/onboarding/building/staff/dashboard implementations are reused, not
replaced. No external transport fallback or automated worker was enabled.

Prepared proposed access SQL, private parameterized bootstrap plan and an offline
18-file integrity manifest/checker. Bootstrap fixes the FORCE-RLS key insertion
boundary with a temporary owner-only INSERT policy removed within the same
transaction; original owner memberships must be restored exactly. Proposed access
has one atomic non-secret F history marker. No live secrets were generated.

Validated: npm run check PASS (format, ESLint, strict types, production build);
npm run test:db-config 118/118 PASS including six F regression tests; npm run
test:demo 3/3 PASS; db:reconcile FORWARD_HEAD_MATCH offline, executed=false;
frozen execute-activation --check PASS. Manifest final hash
 e7ea57e6ae4663a22c7fbbec314cb752e3041d5b50df19cedc425ee403f59c21;
access SQL efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5.
All six F tests include non-superuser embedded bootstrap, restored memberships,
temporary-policy cleanup, unopened access guard, configuration/target/route denials
and private synthetic inbox controls. These are offline tests, not Neon login proof.

See the single Milestone F section in phase1-live-activation-plan.md for the exact
pending TEMP/three-service LOGIN/key/bootstrap/synthetic acceptance scope and
recovery. Current provider/operator TEMP does not rely on PUBLIC, but disconnected
consumer inventory requires founder confirmation. No Package B, remote writes,
credentials, users, key activation, email delivery, commit, push or deployment in F.

Remaining: explicit scoped founder approval; reviewed F-aware guarded execution and
read-only reconciliation (checker deliberately cannot execute); privately installed
credentials/keys and HTTPS; reviewed central binding; synthetic acceptance with
real restricted logins and distinct-backend concurrency. Real Neon-backed login and
CRUD remain disabled and NOT live-verified. Production policy/human review gates
are not treated as approved by development preparation.

Final browser verification: CI production-build Playwright run **26/26 PASS**
(desktop and mobile). Git whitespace check PASS; only CRLF normalization warnings.
.env.local and proposed .env.operator.local are ignored. No secret values were
printed; proposed SQL/configuration contain no operational credentials. Full
repository secret-scanner certification is not claimed. Existing unrelated dirty
work was preserved; no staging or Git mutation occurred.

## Milestone F2 — guarded execution and real-Neon acceptance preparation

Implemented locally, preserving the installed seven-file package and existing
application/domain services:

- scripts/execute-milestone-f.ts and scripts/lib/milestone-f-execution.ts:
  exact source/approval/target/baseline gates, direct operator-only configuration,
  single transaction with advisory/table locks, parameterized bootstrap, exact
  precommit checks, atomic F marker and independent read-only reconciliation.
  Missing authorization never reaches writes; uncertain COMMIT is UNKNOWN and
  never retried automatically. Post-acceptance structural verification remains
  separate from the strict initial-bootstrap reconciler.
- Corrected bootstrap membership restoration using PostgreSQL 18 grantor semantics:
  remove temporary self-grants while preserving existing ADMIN-only grants.
- Native-only SDK/domain acceptance runner, separate desktop/mobile persistence
  config/spec and narrowly scoped audited six-key manager-role fixture command.
  Distinct native backend PIDs/rendezvous are mandatory for the duplicate race;
  no embedded fallback exists. Audit observer is read-only; ordinary business
  operations use restricted services. Precommit cancellation exercises rollback.
- Hash-bound private development receipt replaces the old literal-null interlock,
  avoiding post-install source drift. The actual receipt remains ABSENT; no live
  application activation occurred. Isolated synthetic binding tests block all
  database connection attempts and prove absence/expiry/drift/production denial.
- UTC development lease validation and operation-time expiry guards; runtime/Auth/
  mail passwords must be distinct and separate from Auth/context/rate secrets.
  Runtime remains development-only loopback HTTPS with local synthetic mail.

Read-only Neon evidence: original reconciler MATCHING_INSTALLATION; new F reconciler
MATCHING_NOLOGIN_INSTALLATION, PostgreSQL 18.6, exact approved target/operator,
30 forced-RLS tables, eight restricted NOLOGIN roles, unchanged original history,
five installed activation rows, zero keys/users/accounts/recipes/operators.
Stable catalog fingerprint:
55851a980a6050e57d51e25c04d35309fe4b66d16adfb1619627bbeb9bca060f.
No TEMP, ACL, role, credential, table or data writes occurred. No operational
secrets, private application receipt or .env.operator.local were created.

Validation so far: complete database/security suite 124/124 PASS; new focused
executor tests 4/4 PASS, isolated binding/bootstrap suite 11/11 PASS, demo 3/3 PASS,
forward reconciliation FORWARD_HEAD_MATCH (executed=false), original frozen
installation integrity PASS. A test-only TypeScript NODE_ENV assignment issue was
fixed using Object.assign. Dynamic development-source verification initially
caused broad build tracing; the supported tracing exclusion preserves runtime
hash/path checks and prevents intentionally bundling the whole checkout. Final
static/build/browser results are recorded below after completion.

Current F2 manifest SHA-256:
22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8.
Access SQL SHA-256 remains
efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5.
See the F2 section of the EXISTING consolidated activation plan for exact command
order, approval/private-input shapes, one bounded scope and recovery. No duplicate
activation package/approval document or founder policy approval was created.

Remaining actual gates: explicit bounded founder authorization and disconnected
TEMP-consumer confirmation; privately prepared independent secrets/URLs and trusted
local certificate; one committed bootstrap plus independent reconciliation; private
receipt; real invitation/first-admin/company/manager fixture setup; authorized
native Neon and browser acceptance. No live acceptance was run and no Neon-backed
login/CRUD success is claimed. Independent qualified production security review
and real pooled credentials/concurrency remain unverified. No Package B, commit,
push, deployment, external email or production/customer data.

F2 final validation: npm run check PASS (format, ESLint, strict TypeScript,
production build); final build has no broad-filesystem tracing warnings. Existing
desktop/mobile browser suite **26/26 PASS** against production build; this proves
inactive boundaries/demo regressions, not live Neon acceptance. Complete database
suite **124/124 PASS**, followed by **12/12 focused F2 tests PASS** against the final
manifest, including reused-password denial, receipt gates, grantor preservation,
SQL failure/rollback and lost-acknowledgement reconciliation. Demo **3/3 PASS**.
Git whitespace PASS and targeted operational-secret pattern scan found zero
matches in F2 source/configuration; no full-repository scanner certification is
claimed. .env.local, .env.operator.local and the private receipt path are ignored.
The actual private receipt and .env.operator.local remain absent.

Final proposed manifest remains
22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8.
READY FOR BOUNDED DEVELOPMENT ACTIVATION APPROVAL, not activated or live-accepted.
Next operation after separate explicit approval and private input/config review:
the guarded execute-milestone-f --execute transaction, immediately followed by a
new read-only --reconcile connection. Then install the approved private receipt,
complete real synthetic invitations/provisioning and run authorized acceptance.
No operations after that boundary were performed in F2.

## Authorized F2 execution attempt — stopped before writes

Founder explicitly authorized the exact F2 manifest
22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8
and access SQL
efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5,
conditional on establishing that no other consumer depends on PUBLIC TEMP.
Authorization is received; this is not a request for the same approval again.

Fresh read-only reconciliation PASS: MATCHING_NOLOGIN_INSTALLATION, exact target
and unchanged baseline fingerprint
55851a980a6050e57d51e25c04d35309fe4b66d16adfb1619627bbeb9bca060f;
zero keys/users/accounts/recipes/operators. All 39 pinned source hashes match.

Consumer-impact gate NOT ESTABLISHED: non-UnitRally role token_roles currently
has effective TEMP only through PUBLIC. It is NOLOGIN, has no incoming/outgoing
memberships or owned relations/functions, and no observed active sessions.
These observations do not establish the absence of disconnected or provider-side
role use. The four previously reviewed provider/operator roles retain TEMP without
PUBLIC; the frozen candidate's provider TEMP guard does not include token_roles.
No evidence of an actual token_roles TEMP workload was found, but its absence
cannot be certified from these catalog/session checks. Founder condition 2 says
stop if consumer independence cannot be established, so execution was NOT STARTED.

No guarded write command, PUBLIC TEMP change, service LOGIN/password, operational
key generation, application receipt, synthetic user/company/data creation or live
acceptance run occurred. No uncertain transaction outcome or recovery is needed.
No source/hash changes, original installation replay, external email, Git commit,
push or deployment. Existing modifications were preserved.

Required next evidence: project/control-plane or provider confirmation of the
purpose/consumers of token_roles and that it has no PUBLIC TEMP dependency. Existing
bounded activation authorization otherwise remains recorded; do not fabricate
its disconnectedTempConsumersConfirmed flag or silently change the frozen SQL.
Real login, persistent building/staff/dashboard and native acceptance remain
unverified and disabled. Phase 1 is not yet functional against Neon.


## Stitch frontend implementation — 2026-10-30

Branch: feature/stitch-ui-redesign. Started from a clean working tree. Retrieved
the 36 preferred Stitch screen references from project 6677561350982159393 and
downloaded representative actual HTML/screenshot assets through the Stitch MCP.
No designs were generated or changed.

Implemented shared charcoal/lime/cream shell, local Geist with upstream OFL,
accessible mobile drawer, navigation search, portfolio table/cards and counts
computed from the existing synthetic building repository. Added Units filtering,
sorting/paging, details/edit/create dialogs with shared validation; floor detail
grid; session-only building activity; explicitly demo-only settings; shared auth
presentation, recovery confirmation and expired/denied/session routes. Building
and staff forms, invitations, assignments, lifecycle contract fixture and scoped
dashboard transports were reused. Staff sections expose only returned roles and
capabilities; no new policy defaults or broad manager directory was introduced.
One unused decorative illustration was removed after import/reference search.

Validation: formatting, ESLint, strict TypeScript and production build PASS.
Existing offline database/security suite 124/124 PASS; demo 3/3 PASS. Full browser
suite 32/32 PASS on desktop/mobile, then two additional presentation-route smoke
cases PASS across 14 routes, including screenshot capture and horizontal-overflow
checks. A new-test ambiguous unit-field selector was corrected before the passing
run. Windows process sandbox initially returned spawn EPERM; builds/tests were
rerun with the required local process access. Browser verification used the
production server after a development compilation timeout. Captures inspected for
desktop/mobile dashboard, Buildings, Staff and Login. Git whitespace PASS; targeted
changed/untracked-file scan found zero PostgreSQL URLs/private keys/live-key
patterns (not a full secret-scanner certification).

Backend/server modules, API handlers, schema, SQL, migrations, credentials and
activation executors were not modified. No Neon operation, email, credential
activation, commit, push, merge or deployment occurred.

Boundaries: the lightweight building demo and the typed archive/restore fixture
remain intentionally separate in-memory datasets; staff/persona fixtures remain
isolated. UI settings are per-screen demo preferences, not real company/account
updates. Activity is session-local building activity, not privileged audit reads.
Live scoped routes continue to fail closed. The existing token_roles / PUBLIC TEMP
consumer blocker and live Neon acceptance remain unresolved. These are functional
adaptations of the design families, not a claim of pixel-perfect reproduction of
every generated variant or live Phase 1 completion. Next: founder frontend review
and any focused visual/interaction corrections before an authorized merge.

### 2026-10-30 — Redesigned protected frontend/backend integration

Continued on `feature/stitch-ui-redesign`, preserving the existing uncommitted
redesign. Reused existing building/staff/dashboard Server Actions, domain services,
restricted repositories and Better Auth/onboarding handlers; no backend rewrite.

Implemented fresh server-side self-access resolution for the protected building,
staff and dashboard shells. Shared navigation is derived solely from returned
permission/property pairs, retaining exact delegated-property URLs. Added building
and unit entry links, verified company name, sign-out, a supplied-company-reference
entry form after login, scope-keyed client workspace remounts, protected loading
and generic error boundaries. Building/staff mutation handlers now reject duplicate
in-flight submissions synchronously; stale lists are hidden while requests run.
Existing validation, capability controls, idempotency/version checks, audit,
uncertain-outcome handling and successful-mutation reloads remain authoritative.

Real-service routes: `/secure/buildings` covers building/block/floor/unit list,
create, details, edit, archive and restore. `/secure/team` covers returned employee
profiles, invitations, assignments, suspension/revocation and approved delegation.
`/secure/dashboard` uses authorized stored counts. `/secure/access` uses the
verified `self_access()` projection. Auth routes retain existing guarded handlers.
All remain inactive until the existing private F2 binding is legitimately enabled.
The top-level redesigned overview/buildings/units/floors/activity/settings routes
and explicitly named demo fixtures remain isolated synthetic experiences.
Operational activity has no approved live audience/read API (`auditAvailable=false`);
company/profile/preferences writes have no implemented live service. No invented
endpoints or privileged audit exposure were added. README records the mapping.

Validation: `npm run check` (formatting, ESLint, strict TypeScript, production build)
PASS after correcting a new test's strict undefined-index assertion. Offline
`npm run test:db-config`: 127/127 PASS, including three new permission-navigation
contracts. `npm run test:demo`: 3/3 PASS. Production-server desktop/mobile
`npm run test:e2e`: 36/36 PASS, including URL-parameter activation/fallback denial.
`npm run activation:check`, F2 executor `--check` and real acceptance `--check`
PASS; no acceptance execution or database connection. Frozen F2 manifest remains
`22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8`;
access SQL remains
`efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5`;
all 39 pinned sources match. Git whitespace check PASS; targeted changed/untracked
text scan found no credentialed PostgreSQL URL, private-key block or provider-token
pattern. No tracked environment files except the safe example; `.env.local` and
private activation receipts are ignored. This pattern scan is not a formal secret audit.

Distinct native-backend concurrency NOT RUN: native test URL/confirmation absent,
PostgreSQL server not on PATH. Embedded/queued tests are not independent-backend
Neon evidence. Existing opt-in acceptance explicitly rejects fixture fallback.

One external confirmation remains: Neon/project owner must identify `token_roles`
consumers and confirm none depends on PUBLIC TEMP on project
`damp-sun-42828904`, branch `br-solitary-dawn-b400xlnv`, database `neondb`.
Disconnected/provider consumers cannot be ruled out from catalog/session absence.
Do not change provider-managed roles or run Package B to bypass this condition.
After that confirmation and separate bounded execution authorization, use the
existing guarded F2 executor, independent reconciliation and real acceptance runner.
No SQL, migrations, credentials, accounts, emails, Git mutations or deployment
were performed. Offline integration is validated; live login/persistence/isolation
and merge approval remain separate from this evidence.


## 2026-10-31 — F2 v2 retained-PUBLIC-TEMP development readiness

Implemented locally on main; PROPOSED, NOT APPROVED, NOT EXECUTED. Original frozen
F2 SQL/manifest remain byte-identical (efb82678... / 22398ad1...); original seven-file
installation, foundation migrations, RLS helpers, company/property policies and
business services were not rewritten or rerun. Earlier token_roles consumer
confirmation is unnecessary for THIS new candidate because PUBLIC TEMP and every
provider role/ACL are unchanged. This does not authorize the old revocation package.

Added milestone-f2-v2-development-access-candidate.sql and versioned manifest;
updated existing checker/executor/reconciler and real acceptance wiring. New marker:
PHASE1_MILESTONE_F2_V2_DEVELOPMENT. New approval explicitly accepts retained TEMP,
binds the new package/SQL/full-baseline hashes and exact target, and limits the
lease to one hour. Old approval/receipt shapes reject. Full catalog evidence now
includes PUBLIC TEMP; role limits, leases, NOLOGIN helper roles, original journals,
30 FORCE-RLS tables, ACLs, memberships and bootstrap state remain independently
checked. Lost COMMIT acknowledgement still means UNKNOWN, SELECT-only reconciliation
on a new connection, and no automatic write retry. Existing parameterized bootstrap
is unchanged; its temporary operator SET membership/key-insert policy must disappear
before commit. No new application data grants or provider writes were introduced.

Runtime/Auth/mail checkouts use a separate development TEMP authorization validator.
The existing strict validators are unchanged. Effective TEMP is accepted only with
an unexpired private v2 receipt, exact manifest/source hashes, dedicated service
identity and every other denial intact. Receipt expiry/drift is rechecked for reused
connections. No owner fallback or production exception. Existing in-memory demo UI
remains functional and separate. Application receipt, operational keys and service
credentials have NOT been created/activated. Existing code remains inactive.

Added executable role-boundary and embedded PostgreSQL hostile-TEMP tests: real temp
tables/functions/types cannot replace qualified identity/hierarchy/audit objects;
unsigned/foreign-company access denies; private keys/raw DML/helper role assumption
deny; audit failure rolls back mutation; tainted ownership/schema evidence rejects;
old signed context cannot authorize a new transaction. Actual revised access SQL is
exercised with an isolated non-superuser CREATEROLE operator, fixture database/ACL
and provider-login substitutions explicitly limited to the local environment. TEMP
and ACLs stay unchanged, 6/6/2 limits apply, and repeat execution rejects. This is
not live Neon, native separate-backend or independent human review evidence.

Validation FINAL: npm run check (formatting, ESLint, strict TypeScript, production
build) PASS; npm run test:db-config 132/132 PASS; npm run test:demo 3/3 PASS;
production-server desktop/mobile browser suite 36/36 PASS. Original activation
integrity, revised executor --check and real acceptance --check PASS; acceptance
executed=false, embeddedFallback=false. Initial fixture database grant/generic types
and a refactored guard-location assertion were corrected before the final passing
suite. Windows autocrlf after the prior checkout caused format-only discrepancies;
working files were normalized, and .gitattributes pins canonical LF for reproducible
source hashes. Untouched frontend bytes match HEAD; no UI redesign was performed.
Git whitespace and targeted credential-pattern scan PASS (synthetic test literals
only). No new private approval/input files. No commit, push, deployment or Neon query.

Frozen v2 review hashes:
- milestone-f2-v2-package.json:
  954adbaec3517fae47810fda4b5e6cf112d55794c416a4f543976cb4fc43fc61
- milestone-f2-v2-development-access-candidate.sql:
  6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836
48 pinned artifacts. Candidate generation is offline, checks canonical LF and never
overwrites original F2 artifacts. Any later source change requires new hashes/review.

Remaining approval: one bounded development-only run on damp-sun-42828904 /
br-solitary-dawn-b400xlnv / neondb, subject to fresh matching read-only preflight;
three restricted service credentials, isolated temporary keys, existing synthetic
bootstrap, private loopback/local-sink binding, two synthetic companies/four total
subjects, acceptance records and real login/persistent CRUD/staff/dashboard/RLS/
concurrency/browser acceptance. No external email, real users, provider changes,
Package B, additional migrations or deployment. Exact receipt shapes, execution
order and recovery are in the existing consolidated activation guide, F2 v2 section.

Residual risk requiring explicit acceptance: TEMP permits session-local object and
resource creation, so compromised direct SQL credentials can exhaust CPU/storage;
application timeouts/pool limits are not hard quotas on hostile direct connections.
Expiry/NOLOGIN does not terminate existing sessions. A committed incident requires
separately approved service draining/disabling, key/session invalidation and operator
or provider intervention where backend termination privileges are unavailable.
PUBLIC TEMP restoration is never needed. Production cryptographic/key-custody review
remains separate. Ready for explicit DEVELOPMENT activation approval, not activated
or production-approved; fresh live baseline/transport and real acceptance remain.

## 2026-10-31 — Authorized F2 v2 execution attempt: NOT COMMITTED

The founder explicitly authorized the bounded F2 v2 synthetic development run in
conversation. Exact manifest SHA-256
`954adbaec3517fae47810fda4b5e6cf112d55794c416a4f543976cb4fc43fc61`
and SQL SHA-256
`6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836`
passed the existing checker, including all 48 pinned artifacts. No frozen source
was modified. Target verified directly: damp-sun-42828904 /
br-solitary-dawn-b400xlnv / neondb; PostgreSQL 18.6; operator neondb_owner.

Fresh read-only preflight returned MATCHING_NOLOGIN_INSTALLATION. Recovery checks
confirmed CREATEROLE and the required role administration/signal/termination
privileges for the three restricted service identities; no service sessions
existed. A temporary, lease-bounded loopback HTTPS helper passed certificate and
hostname verification and was stopped/restarted successfully before execution.
The earlier local development process holding Next.js's project lock was stopped;
source files and the founder's original .env.local were preserved.

The existing guarded executor was invoked ONCE with the approved private receipt
and inputs. Exact reported failure:
`STOP: Milestone F ROLLED_BACK. Details suppressed. Reconcile on a new connection; never retry automatically.`
Its catch block discards the underlying exception; the specific failing SQL or
assertion cannot be established from this output. No cause is inferred and no
write was retried. Investigating that diagnostic limitation is the next local
task; changing a pinned source requires renewed package review/hash approval.

Independent reconciliation on a NEW read-only connection returned
MATCHING_NOLOGIN_INSTALLATION, full baseline SHA-256
`08d45593f600a80a287231a347950a5deec6b4501a85918eb8f18c18f22229c5`.
Keys/users/accounts/recipes/operators were each zero. A second read-only recovery
check confirmed all three service roles remain NOLOGIN/NOSUPERUSER/NOBYPASSRLS/
NOINHERIT and zero service sessions. Original installation verification, forced
RLS and full catalog/provider/default/database ACL fingerprint remain unchanged.
PUBLIC TEMP was preserved. No synthetic company or application data was created.

Real login, hierarchy persistence, staff/revocation, dashboard, company isolation,
audit, independent-backend concurrency and desktop/mobile persistence acceptance
were NOT RUN because activation failed. The HTTPS 200 login-page response proves
local presentation/transport only, not authenticated Neon functionality. Phase 1
is NOT live-functional on this evidence.

The HTTPS helper was stopped. Task-created operational secret/environment inputs,
SCRAM material, acceptance passwords and exported TLS private key were removed;
the original .env.local remains untouched. The temporary personal-store private
key and exact user-root trust entry were both independently verified absent after
Windows removal confirmation. Private non-secret approval and
preflight evidence remain ignored. No credentials were activated remotely, no
session termination or recovery SQL was needed, and no commit/push/deployment ran.

## 2026-10-31 — F2 rollback defect reproduced and corrected locally

No activation retry, remote writes, credentials, operational keys or users were
created. Existing uncommitted work was preserved. Both error-hiding sites were
identified: executeF's bare catch discards the cause, and its CLI suppresses all
details. The historical raw exception/SQLSTATE cannot be recovered from that log.

A deterministic rollback cause is proven: the initial default-search-path
fingerprint and locked safe-search-path fingerprint render identical foreign-key
constraints differently. SELECT-only checks on the confirmed Neon target produced
`08d45593f600a80a287231a347950a5deec6b4501a85918eb8f18c18f22229c5`
before setting the safe path and
`38e505f8ce0e5dc18a905aaa256c93b95b9147875eb811a9b498c0ab473c5b0e`
afterward, with ONLY the constraints component changed. The first value matches
the failed execution's approved baseline. Thus the old locked inspection rejects
unchanged state with `Security baseline drift`, before access SQL/bootstrap. This
is a JavaScript assertion, not evidence of a PostgreSQL SQLSTATE. Lock privileges
were separately checked SELECT-only and are sufficient; no privilege workaround
was needed. Local PostgreSQL 18.6 independently reproduces the rendering difference.

Added an unapproved VERSIONED EXECUTOR OVERLAY, not another installation package:
scripts/execute-f2-v3.ts, check-f2-v3.ts, generate-f2-v3-manifest.ts,
scripts/lib/f2-v3-execution.ts, f2-v3-diagnostics.ts,
tests/database/f2-v3.test.ts and security/f2-v3-executor-package.json. All approved
v2 SQL, manifest and 48 pinned sources remain byte-identical and pass their checker.
Every repaired read-only fingerprint now runs under transaction-local
pg_catalog,pg_temp before comparison with the identically configured write
transaction. No constraints or privilege checks were removed from the fingerprint.

The overlay preserves the original v2 SQL/bootstrap/installed marker identity and
requires a separate approval binding executorRevision=3 and executorSha256. It
rejects old approvals. Errors now expose safe stage/statement ordinal, SQLSTATE
where supplied, allowlisted guard/assertion/object/function/constraint metadata,
and transaction outcome. Raw messages, parameters, SQL, detail/hint/where, URLs,
keys, stack and cause are not serialized. Failed rollback/lost COMMIT remains
UNKNOWN. A failure closes the original transport and reconciles ONCE on a new
read-only connection, with no automatic write retry. Reconciliation cleanup cannot
mask its original exception. Key-buffer cleanup includes configuration failures.

Repaired full Neon reconciliation was run READ ONLY and returned
MATCHING_NOLOGIN_INSTALLATION with the canonical 38e505f8... baseline and all five
bootstrap counts zero. No application/RLS/ACL/provider/TEMP change was made.
The 13 focused regression tests pass, including actual PostgreSQL rendering,
old-executor rejection before access SQL, fixed-path success, SQLSTATE and metadata
retention, redaction, precommit failure, lost acknowledgement, failed rollback,
both reconciled states, original-error preservation and old-approval rejection.

New proposed executor-overlay manifest SHA-256:
`49a174ac377afe71a4c4a4d839de59461c00655d89fa28cb6feb2e447dd2d34a`.
Original v2 manifest remains 954adbae... and SQL remains 6b19c8aa... (full hashes
in the existing activation guide). Fresh explicit overlay approval and a new
bounded lease/canonical baseline are required before another execution. Existing
SDK acceptance has its own default-path fingerprint receipt; do not substitute
the canonical executor receipt baseline. Real Neon login/CRUD acceptance remains
unexecuted. No commit, push or deployment.

Validation for this correction: npm run check PASS (formatting, ESLint, strict
TypeScript, production build); full npm run test:db-config run 144/144 PASS;
finalized focused f2-v3.test.ts run 13/13 PASS, including the subsequently added
reconciliation-cleanup regression. Original v2 and new overlay offline integrity
checks PASS; Git whitespace and targeted credential/private-key pattern checks
PASS. No browser/live mutation acceptance was run for this executor-only fix.

## 2026-10-31 — Final authorized F2 v3 attempt: FAILED — DEFERRED

Exactly ONE guarded execution attempt was made under the founder's final explicit
authorization. No automatic or manual retry occurred. Main and all prior work
were preserved. The approved target was verified read-only as damp-sun-42828904 /
br-solitary-dawn-b400xlnv / neondb, PostgreSQL 18.6. All 48 v2 artifacts and the
v3 overlay passed integrity verification:

- V2 manifest: 954adbaec3517fae47810fda4b5e6cf112d55794c416a4f543976cb4fc43fc61.
- Access SQL: 6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836.
- V3 executor: 49a174ac377afe71a4c4a4d839de59461c00655d89fa28cb6feb2e447dd2d34a.

Fresh canonical preflight returned MATCHING_NOLOGIN_INSTALLATION and baseline
38e505f8ce0e5dc18a905aaa256c93b95b9147875eb811a9b498c0ab473c5b0e,
with zero keys/users/accounts/recipes/operators and no service sessions. Operator
role-administration and backend signal/termination privileges were verified for
all three service identities. Isolated access-restricted local material was
prepared with expiration 2026-10-31T12:53:29.127Z (05:53:29 Pacific), within one
hour. The original founder environment was not overwritten.

The existing scripts/execute-f2-v3.ts was invoked once. It reached COMMIT after
the earlier activation stages and precommit checks, then returned this sanitized
failure:

```json
{"outcome":"UNKNOWN","diagnostic":{"stage":"commit","sqlstate":"XX000","message":"Activation step failed; untrusted error text withheld"},"retry":false}
```

UNKNOWN is the initial transaction-outcome classification, not a claim of a
committed activation. The executor closed that transport and independently
reconciled on a NEW read-only connection: VERIFIED,
MATCHING_NOLOGIN_INSTALLATION, identical canonical baseline, and all five
bootstrap counts zero. A further independent read-only recovery check confirmed
the same result, all three service identities NOLOGIN/NOSUPERUSER/NOBYPASSRLS/
NOINHERIT and zero service sessions. Thus no activation was committed. The full
catalog fingerprint and original installation verification confirm unchanged
FORCE RLS, provider/default ACLs, PUBLIC TEMP and signed-identity helpers.

Exact unresolved blocker: PostgreSQL COMMIT failed with SQLSTATE XX000. The
approved sanitizer withholds the untrusted server message; no more specific
cause is asserted. Per the founder's final-attempt instruction, no further
activation troubleshooting, replacement candidate, privilege changes or retries
were undertaken. Sanitized execution evidence and non-secret private approval/
preflight records remain under ignored .unitrally paths.

Cleanup: task-created runtime/Auth/mail URLs and passwords, operational signing/
encryption/session material, SCRAM/private bootstrap inputs, acceptance passwords
and the temporary operator environment were deleted and verified absent. The
original .env.local was preserved. Restricted file deletion initially returned
access denied in the sandbox and then succeeded using the same authorized user
context that created the files. No HTTPS helper or certificate was created during
this attempt; no active application pools needed draining and no remote cleanup
SQL/session termination was necessary. No credentials remain activated remotely.

Real admin login, persistent building/block/floor/unit CRUD, staff assignment/
revocation, dashboard counts, company isolation/audit, separate-backend concurrency
and desktop/mobile persistence acceptance were NOT RUN because activation did not
commit. No synthetic companies or users were committed. Phase 1 is NOT verified
functional against Neon. Existing implementation and original installed database
foundation are preserved for Phase 2; activation is explicitly deferred. No real
data, external email, unrelated migration, Package B, commit, push or deployment.

## Phase 2 resumed local implementation — 2026-10-31

Branch: feature/phase-2-residents-occupancy (base 67c2734). Existing uncommitted
Phase 1/F2/v3 work was preserved; nothing committed, pushed, merged or deployed.
Recovery found no completed Phase 2 module to reuse. Existing app shell, design
components, identity contracts, audit conventions, Drizzle model and test tooling
were reused. Phase 1 activation remains deferred after COMMIT SQLSTATE XX000.

Founder conversation confirmed one household per unit with multiple members;
DL-P2-001 records that approval only. No new live permission or role was approved.

Implemented: strict typed person/contact, ownership and household commands;
transactional memory specification; prepared PostgreSQL repository with serialized
property revisions, durable request digests and atomic audit callback; scoped
metrics; nine-table forward-only Drizzle candidate with tenant-consistent FKs,
GiST overlap exclusions, primary-member constraint, immutable period/event history
and forced deny-only RLS. Original applied migration journal and frozen candidates
were not changed. The SQL adapter requires an injected signed/fresh-authorized
Phase2UnitOfWork; no production provider or credentials are supplied. Secure route
and API fail closed rather than using owner connections or demo records.

UI: residents and owners directories/profiles, person add/edit/archive/restore,
recorded-owner assignment/end, household move-in with multiple members, whole-
household move-out, unit details, history, property/date metrics, portfolio counts,
search/filter/sort/pagination and admin/assigned-manager/revoked demo fixtures.
Routes: /residents-demo, /owners-demo, /occupancy-demo and unit/profile subroutes.
Changes survive client navigation only and reset on refresh. No localStorage,
customer records, verified identity/contact claims or financial clearance implied.

Stitch project 6677561350982159393 reused. Three preferred visual references:
dd149ab410674d50b44137615aa128b3 (residents/profile),
a4bc186e2fed41d7ac972299894076f7 (ownership/household),
cc19c890e1e945ff9d027ebbf3db678a (mobile). One superseded generated draft retained.
Original Phase 1 screens/design system were not edited. Downloaded references and
policy caveats are in .stitch/designs/PHASE2_REFERENCES.md. Generated screens are
visual references, not policy approvals; unsupported actions were not implemented.

Validation: npm run check passed formatting, ESLint, strict TypeScript and build.
npm run test:db-config passed 149/149, including four Phase 2 domain/SQL tests.
npm run test:demo passed 3/3. Embedded PGlite PostgreSQL 18.6 exercised actual
candidate constraints, RLS denial, tenant FKs, overlap conflicts and the prepared
SQL adapter including audit-failure rollback. This is not independent-backend or
live-Neon authorization evidence. Offline Drizzle snapshot/model parity passed;
npx drizzle-kit check and original execute-f2-v3.ts --check passed. No dependencies
were added. Browser validation exposed and fixed new select accessible-name issues,
a revoked-alert selector collision and malformed Unicode in new Phase 2 copy.
Browser final outcome is recorded below.

Remaining: approved module permissions and PII audiences; mandatory/verified fields,
retention and backdating/correction authority; co-owner shares/legal evidence;
existing-household member changes; reviewed Phase 2 trusted UoW/RLS/audit helpers;
cross-module unit-archive guards for active ownership/occupancy; native separate-
backend concurrency and live persistence acceptance. End dates are half-open
boundaries, not a claim about legal ownership. No grant, key, runtime activation,
Neon query/write, reset, seed, real user or email was performed. Live use requires
separate Phase 1 activation authorization, reviewed Phase 2 security/migration
approval and real end-to-end verification. Ready for frontend review only.

Final Phase 2 browser run: CI=1 npx playwright test --workers=2 passed 42/42
(desktop and mobile, including six Phase 2 cases). Actual local screenshots were
reviewed at 1440px and 390px. Remaining shell/table encoding defects were corrected;
affected checks were rerun as recorded below. Git whitespace check passed. A
filename-only secret-pattern scan found no Phase 2 source/design/candidate matches;
existing security test fixtures contain intentional fake credential/redaction
strings, not newly generated operational credentials. .env.local and .unitrally
remain ignored. No files were staged or committed.

Final display-fix verification: npm run check passed again; affected Phase 2 and
foundation desktop/mobile browser rerun passed 12/12. Full suite earlier passed
42/42. No outstanding local check failures. The final candidate hash remains
8342f210cb53f494e67b6bf8aeb1074fe7678fa178677ee76e04e630987ae9f9.

## Phase 2 final frontend review — 2026-10-31

Continued on feature/phase-2-residents-occupancy; all earlier uncommitted changes
preserved. Existing resident/owner/household services, memory repository, prepared
PostgreSQL adapter and three Stitch references were reused without regeneration.
Added explicit restore confirmation with cancel behavior; keyed local form state
to current property/demo role so scope changes discard old dialogs and drafts;
clear stale success/error feedback on reload/new forms. No live permission, RLS,
SQL candidate, migration, connection or activation behavior changed.
Expanded desktop/mobile regression coverage for resident edit/archive/restore,
masked optional contacts, empty search, multi-member move-in, and dialog/data
removal after demo revocation. Demo-role controls remain synthetic test fixtures,
not approved production permissions. Live Phase 2 still fails closed. Final test
results follow below. No Neon queries/writes, credentials, real data, commits,
pushes, merges or deployments performed.

Final review results: npm run check passed formatting, ESLint, strict TypeScript
and production build. npm run test:db-config passed 149/149; npm run test:demo
passed 3/3. Full CI Playwright run covered 46 desktop/mobile cases: 45 passed,
one existing desktop Building workflow was marked flaky after a browser-context
teardown timeout and passed its configured retry. All ten Phase 2 browser cases
passed on first attempt. A separate no-retry rerun result follows below.
Frozen F2/v3 package and Drizzle journal checks passed. Phase 2 SQL candidate hash
remains 8342f210cb53f494e67b6bf8aeb1074fe7678fa178677ee76e04e630987ae9f9.
Git whitespace check passed; Phase 2 source secret-pattern scan found no matches.
No Phase 1 business/backend regression was identified. This supports review of a
scoped demo-only Phase 2 change, not live persistence/security activation. Existing
unrelated F2 changes in the dirty working tree must be separately reviewed when
assembling a future commit; nothing was staged or merged by this task.
Separate desktop Building workflow rerun with one worker and retries disabled:
1/1 passed. The original teardown flake remains recorded; no application timeout
or security check was weakened. Final branch: feature/phase-2-residents-occupancy.


## Scoped Phase 2 Git release validation

Validated the isolated origin/main (67c2734) plus Phase 2 tree, excluding uncommitted
F2 v2/v3 implementation, activation SQL and credentials/TEMP changes. Earlier
149-test evidence above came from the mixed working tree; this release passed
131/131 database/security/domain tests, 3/3 demo tests and 46/46 desktop/mobile
browser cases with retries disabled. Formatting, ESLint, strict TypeScript,
production build, original activation assembly, forward Drizzle head/journal,
Phase 2 snapshot/parent/hash and whitespace checks passed. Secret-pattern review
found no credentials, environment files, private receipts or generated outputs
in the intended release. New SQL remains an offline deny-only candidate. No Neon
connection, SQL, credentials, users or deployment were involved. Live Phase 2
permissions/PII policies, trusted transaction/RLS/audit integration, archive guards
and separate migration/activation approvals remain outstanding.

## Phase 3 safe local billing and collections implementation — 2026-11-01

Work is on feature/phase-3-billing-collections at the reused isolated checkout
D:/unit-rally/unit-rally/.unitrally/phase2-release, based on main 367f716.
The original main checkout and its 29 unrelated F2 working-tree entries remain
preserved. Nothing is staged, committed, pushed, merged or deployed.

Implemented exact string/BigInt minor-unit contracts, typed domain services,
transactional in-memory specification and a prepared normalized PostgreSQL
repository behind a trusted injected unit-of-work contract. Demo routes provide
fixed monthly charges, applicability/version ending, explicit generation preview,
idempotent drafts, separate issuance, pending manual cash/bank evidence,
independent verification, exact partial/final allocations, immutable demo receipts,
print, append-only full reversals, unit balances/history, search/pagination and
month/as-of financial summaries. Proof is never counted as collected. Receipt
allocation balances are frozen and checked against PostgreSQL; subsequent postings
and reversals do not rewrite the original. Demo state resets on refresh.
Role/property selectors are synthetic authorization fixtures, not policy approvals.

Nine new Drizzle tables and one deny-only forward SQL candidate are prepared in
src/lib/db/phase3-schema.ts and db/phase3-candidates. SQL includes tenant-consistent
foreign keys, exact amounts, rate exclusion constraints, immutability guards,
locked posting invariants, deferred aggregate checks, frozen receipt reconciliation,
FORCE RLS and no application grants. Candidate SHA-256:
4f51032c617815ee490f008770464f649d4aebeee00ed0d4b224c3bbc696a07e.
Phase 1/2 SQL, schemas, applied migration journal and activation packages are
unchanged. No migration or Neon operation was executed.

Ten desktop and one mobile Stitch references were generated and downloaded in
existing project 6677561350982159393; IDs are in .stitch/designs/PHASE3_REFERENCES.md.
No existing Stitch screen/design system was changed. Shared app shell/tokens and
responsive dialogs/forms were reused; desktop/mobile receipt screenshots were
visually reviewed. Fixed the charge-code HTML pattern for modern Unicode-v regex.

Validation: 136/136 database/security/domain tests and 3/3 demo tests passed.
Embedded PGlite PostgreSQL 18.6 exercised the actual normalized adapter, constraints,
receipt reconciliation, transaction/audit rollback and restricted access denial.
Memory concurrency tests cover idempotence and competing final-balance postings.
These are not native independent-backend or live Neon evidence. Full browser run
initially passed 48/50: existing Building workflow and Phase 2 owner workflow hit
30-second test/context teardown timeouts. Final single-worker no-retry run and
final source checks are recorded below when complete. No timeout was increased.
Snapshot/model/parent/hash parity, original activation assembly, forward Drizzle
head and journal checks passed. Whitespace and secret-pattern review passed.

Live gates: API/runtime remain fail-closed (503 when unavailable), no owner fallback
or credential read. Trusted fresh-session UoW, command-only financial security
helpers, RLS/audit enforcement, production error mapping, approved scoped grants,
reviewed Phase 2/3 migrations and live separate-backend acceptance remain required.
Do not activate by granting raw financial DML to runtime roles. Phase 1 activation
remains deferred; it was not retried. Pending founder policies are listed in the
Phase 3 draft SDD and Decision Log: payer liability, legal numbering, taxes,
penalties/grace, refunds/credits/write-offs, excess allocations, backdating,
verification/reference evidence, charge/proration/due rules, financial grants,
PII/export audience and approval/delegation ceilings. No approvals are invented.

Final Phase 3 results: npm run check passed formatting, ESLint, strict TypeScript
and production build after the charge-code pattern fix. The final full production
browser run (CI=1, one worker, retries=0) passed 50/50 desktop/mobile cases;
previously timed-out Building and Phase 2 owner workflows passed in 6.2s and 5.2s.
No existing test timeout, authorization or security assertion was weakened.
Final targeted formatting and model/snapshot/lineage/hash checks passed. Secret-
pattern/sensitive-artifact review covered 54 changed/untracked paths with no
matches; git diff --check passed. Original 319 preserved-file fingerprints and
prior append-only notes still match, root main remains 367f716 with 29 unrelated
entries, and the index is unstaged. Ready for local Phase 3 frontend review only;
no live financial workflow or native multi-backend behavior is claimed verified.


## Phase 3 scoped final review and release validation

Revalidated the isolated Phase 3 tree from main 367f716, excluding all 29 original
F2 entries. Formatting, ESLint, strict TypeScript and production build passed;
136/136 database/security/domain tests, 3/3 demo tests and 50/50 desktop/mobile
browser cases passed. Browser retries were disabled and no timeouts/assertions
were weakened. Eleven Stitch references and responsive receipt flows were reviewed.
Phase 3 model/snapshot/parent/SQL hash parity, existing activation assembly,
forward Drizzle history, whitespace and secret/artifact checks passed. Candidate
hash remains 4f51032c617815ee490f008770464f649d4aebeee00ed0d4b224c3bbc696a07e.
Only 54 Phase 3 source/design/schema/test/documentation paths are in the intended
release. Original F2 files have recovery copies and fingerprints outside Git;
shared attributes/tracker additions are append-only and contain no F2 approval.
Live billing remains disabled. Pending financial policies, restricted financial
RLS/command/audit integration and separate migration/activation approvals remain
required. No Neon operation, credential activation, real data or deployment was
performed. The Git checkpoint authorizes code integration only, not live finance.
