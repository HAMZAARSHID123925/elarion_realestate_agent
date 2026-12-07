# UnitRally

Elarion's occupied residential building management application. Includes the Next.js foundation, prepared Neon tooling and a clearly labeled in-memory building demo. Database integration remains deferred.

Phase 1 / Milestone A adds local invitation activation, operator provisioning,
scoped revocation and security-package preparation. Live Auth remains disabled.
See [activation and operator setup](docs/02-management/security/milestone-a-activation-package.md).
Offline package check: `npx --no-install tsx scripts/milestone-a-package.ts --check`.

## Run locally

Use **Node.js 24.x and npm 11.x** (verified locally with Node 24.15.0 / npm 11.12.1). From the repository root:

```powershell
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The root redirects to `/dashboard`. The dev and production servers bind to loopback by default. No environment file or database account is needed for this preview.

## Configure private environment values (optional for demos)

From `D:\unit-rally\unit-rally` run:

```powershell
npm run env:setup
notepad .env.local
```

The setup command creates `.env.local` from `.env.example` only if absent. It never
overwrites an existing file. In that private file, paste the **pooled Neon URL**
after `DATABASE_URL=` and the **direct/unpooled Neon URL** after
`DATABASE_URL_DIRECT=`. Use the intended dedicated disposable development database
for both. Copy each URL independently from Neon; do not derive one by editing the
hostname. The application role must eventually be restricted/non-owner; migration
credentials are separate. Never paste these values into chat or commit them.

Use `sslmode=require` or `sslmode=verify-full`; optional `channel_binding=require`
or `prefer` is supported. The adapter always verifies the certificate and hostname,
including for `require` input. Duplicate, disabled and unsupported options are
rejected. Required channel binding must negotiate SCRAM-PLUS before application
queries. URL syntax cannot prove the target is the approved disposable database.
The unused runtime factory also requires the dedicated `unitrally_runtime` user
and checks its privileges before handing out a connection; owner credentials are
not accepted. Provisioning that role still requires separate write approval.

```powershell
npm run env:check
npm run dev
```

`env:check` only validates local syntax and prints variable names/status/errors,
never values. It makes no network/database calls; blank placeholders cause an
understandable error and a nonzero exit. It is optional and is not part of demo
startup, builds or CI. Next.js automatically loads `.env.local` for its server
runtime; restart the dev server after editing. Existing process environment values
take precedence over the file. Both demos remain usable with missing/blank URLs.
The unused server-only database factory reads `DATABASE_URL` only when explicitly
called; direct URL validation is reserved for separately approved migration work.
No migration command or connection is enabled by this setup.

No other credentials are required by the implemented application. Future API,
Auth and storage providers are NOT IMPLEMENTED and remain unselected; add their
documented names privately only when their integrations are approved. Never use
`NEXT_PUBLIC_*` for secrets. `.env.local` and other private env files are ignored;
only the empty commented `.env.example` is versioned.

## Verification commands

```powershell
npm run format:check
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

`npm run check` runs formatting, lint, generated Next.js route types, strict TypeScript and the production build in order. `npm run format` formats application/configuration files; approved SDDs and AGENTS.md are excluded. `npm run start` serves an existing production build. CI runs these checks plus Chromium smoke tests without credentials or deployment.

On restricted Windows machines, if Chromium cannot be extracted to the user-wide cache, use the ignored project cache for both installation and tests:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.cache/ms-playwright'
npx playwright install chromium
npm test
```

Direct dependency versions are pinned and `package-lock.json` records the dependency tree. TypeScript 5.9 and ESLint 9 match the declared peer ranges of the Next.js lint plugins; runtime/framework versions were checked against npm metadata and official installation guidance before setup. npm reports ESLint 9 as out of support, but the current React/import/accessibility plugins do not yet declare ESLint 10 compatibility. No forced peer overrides are used; upgrade the lint stack together when compatible releases are available.

## Structure

```text
src/app/                       App Router layouts, dashboard, loading/error/404
src/components/layout/         Shared shell, page header, decorative illustration
src/components/ui/             Owned shadcn-style primitives
src/lib/utils.ts               Shared class-name utility
src/lib/validation/            Documented future schema boundary (no business rules)
src/lib/db/                    Documented future database boundary (no clients)
src/server/                    Documented server-only domain-service boundary
tests/e2e/                     Browser smoke tests for this slice
.github/workflows/ci.yml        Lint/type/build/format/browser checks
docs/                          Approved specifications and implementation evidence
```

No speculative domain directories are created. Future domain services must import `server-only`, enforce approved server-side authorization and call bounded transactional database operations. Presentational components receive data through props; lint blocks direct imports of server/database modules using the configured aliases. This import rule is a layering aid, not authorization.

## Configuration and scope

`.env.example` contains blank DATABASE_URL and DATABASE_URL_DIRECT names for Neon. They are server-only and are not read by the disconnected preview. P1-T02 prepares Drizzle/pg tooling; no remote target is authorized or connected. Never put service credentials in `NEXT_PUBLIC_*`, application fixtures, screenshots or Git. Generated builds, local env files, private uploads, caches and test traces are ignored.

Colors and semantic tokens in `src/app/globals.css` match `docs/00-master/DESIGN_SYSTEM.md`. The initial font uses a local system sans-serif; no external font downloads are required. `components.json` establishes shadcn aliases and CSS-variable conventions; no component generator is run automatically.

`agentRules: false` disables Next.js development-time instruction generation so starting the app does not append framework instructions to the approved AGENTS.md. Configuration follows the upstream [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [ESLint](https://nextjs.org/docs/app/api-reference/config/eslint) and [Tailwind Next.js](https://tailwindcss.com/docs/installation/framework-guides/nextjs) guidance.

The preview has no data access, authentication, authorization, invitations, business KPIs or operational modules. It is not a secured staff workspace and is not ready for live customer data. No database, migrations, external infrastructure or deployment is part of this task. Pending policies and approved decisions remain unchanged.

## Manual verification

1. Start the app, visit `/`, and confirm it opens the overview with the Foundation preview label and disconnected-data explanation.
2. Select “View workspace status”; confirm it moves to the status section. Only Overview appears in navigation.
3. Reload and press Tab then Enter; the skip link moves focus to main content.
4. Check 375px, 768px, 1280px and 1440px widths for readable layout and no horizontal page overflow.
5. Visit `/missing-page` and follow “Return to overview.”

P1-T02 Neon setup, offline checks and remaining target/approval gates are documented in [the development database guide](docs/02-management/LOCAL_DATABASE.md). Run `npm run test:db-config` for offline configuration tests; `npm run db:generate` generates reviewed SQL locally once schema exists. No migration/reset command is exposed.

## Building management demo (P1-T03A)

Run `npm run dev`, then open `/buildings` or select **Buildings · Demo** in
navigation. Explore synthetic Karachi, Islamabad and Lahore buildings; add/edit a
building, optional real blocks, mandatory floors and units. Every mutation has a
demo review step. Use Reset demo data to restore samples. Browser refresh or
leaving/remounting this workspace resets edits; nothing is persisted or stored in
localStorage. No environment variables, authentication or database connection are
needed. This is an unsecured prototype for synthetic data only.

`npm run test:demo` checks the typed in-memory repository. `npm test` includes the
building workflows on desktop/mobile alongside the unchanged foundation tests.
Repository/form validation uses Zod; prototype normalization is trim + Unicode NFC

- JavaScript lowercasing. Database Unicode parity, concurrency, RLS, transactional
  audit and production validation remain separate reviewed integration work. Address
  requirements, unit types and area catalogs remain pending; this demo does not
  select business defaults. No archive/delete/restore workflow is implemented.

## Authentication preparation

`/login` explains invitation-only access and pending activation. `/secure` denies
unauthenticated access. Existing dashboard/building routes remain disconnected
synthetic demos. No live login method, account provisioning or company-data access
is enabled. Do not replace restricted credentials with an administrator URL.
See `docs/02-management/security/milestone2-implementation.md` for local test
coverage, the offline RLS candidate and separate database/Auth activation gates.

Milestone 2B prepares invitation-only email/password, verified enrollment and
password reset. Forms remain inactive until separately approved database/security
activation; no real email or account is created. The exact proposed SQL hashes and
remaining gates are in `docs/02-management/security/milestone2b-activation-package.md`.
Run `npx --no-install tsx scripts/check-security-activation.ts --check` to validate
that offline package; the checker cannot execute it.

## Milestone B building integration

Run `npm run dev` and open `/building-integration-demo` to exercise the new typed
building/floor/unit forms, optional blocks, archive/restore and conflict feedback
with synthetic Pakistani records. This explicit demo resets on refresh and has no
database/authentication authority. The original `/buildings` demo is preserved.

`/secure/buildings?companyId=<authorized-company-uuid>` is the separate persistent
entry point. It remains disabled until the reviewed Auth/RLS/runtime activation;
it never loads demo data as a fallback. Neither demo requires database credentials.
No new environment variables or dependencies are needed for Milestone B.

See [Building backend and activation notes](docs/02-management/security/milestone-b-implementation.md)
for contracts, offline SQL scope, checks, concurrency limits and remaining approval gates.

## Milestone C staff and dashboard demos

Run `npm run dev`, then open [Staff demo](http://127.0.0.1:3000/staff-demo) or
[Scoped dashboard demo](http://127.0.0.1:3000/operations-demo). Select a synthetic
permission fixture to exercise company administration, exact-target property
delegation, explicit grants, invitation statuses and registered-building/unit counts.
All fixture changes reset on refresh/persona change; no email or database is used.

Prepared `/secure/team` and `/secure/dashboard` routes remain inactive until separate
Auth/RLS/runtime approval. No new environment values or dependencies are required
for these demos. Encrypted invitation staging takes an explicitly injected server
key; neither key provisioning nor a delivery worker is activated.

See [Staff and dashboard contracts / activation requirements](docs/02-management/security/milestone-c-staff-dashboard.md).
Offline package check: `npx tsx scripts/milestone-c-package.ts`.

## Phase 1 integration and activation review

Run `npm run activation:check` for the single current A/B/C hash/order/assembly
review. This is an offline check with no database execution interface. Run
`npm run test:db-config` for the serial offline database/security suite and
`npm run test:demo` for the existing fixture tests; CI runs both.

See [Consolidated live activation and acceptance plan](docs/02-management/security/phase1-live-activation-plan.md)
for the exact target, hashes, policy gates, configuration and recovery sequence.
Prepared Auth/onboarding/building/staff/dashboard composition and encrypted
invitation delivery remain disconnected from live routes. Filling environment
values does not activate credentials, users or email. Demo routes remain usable.
Do not run the historical migration runner or paste compiled SQL to activate Phase 1.

Milestone E adds a separately guarded operator command, restricted invitation worker
and forward Drizzle head. `npx tsx scripts/execute-activation.ts --check` validates
the executable source manifest without connecting. Its `--reconcile` mode is SELECT-only;
`--execute` requires separate explicit founder approval and an exact approved record.
The example record remains PROPOSED_NOT_APPROVED and cannot execute anything.

`npm run db:reconcile` verifies the forward model/head; `npm run db:generate` now
generates only forward candidates from that head, never duplicate activation ALTERs
or edits to the original migration journal. Do not run raw drizzle-kit push/migrate
against the foundation baseline. Optional worker/provider/keyring configuration and
the opt-in local native concurrency probe are documented in the consolidated plan.
No environment value enables the worker, live routes or automatic email delivery.

### Composed synthetic development acceptance

Run `npx tsx --test tests/database/development-integration.test.ts` to exercise
real Better Auth enrollment/login, company activation, RLS-protected building
services, encrypted staff invitation/worker, scoped dashboards and revocation
against one isolated embedded PostgreSQL database. No environment files, Neon
connections or external email service are used. Synthetic recipes are temporary
test configurations, not approved real-user role defaults.

The injected `createSyntheticEmailSink` is process-local, accepts only
`@example.invalid` recipients and same-origin security links, expires messages
after 15 minutes, and refuses production use. There is no public inbox route,
provider fallback or secret logging. Production browser smoke tests continue to
verify the disabled live interlocks; this test does not activate `/secure` routes.

Real Neon development login/CRUD still requires separately approved security SQL,
restricted credential/key binding, TEMP resolution and controlled synthetic-data
authorization. See the development-versus-pilot section of the existing activation
plan; do not treat missing production mail/custody decisions as a reason to repeat
completed local implementation.

### Milestone F development wiring (inactive)

The existing dashboard/demo needs no database credentials. Live routes remain
closed without the explicit private, hash-bound development authorization receipt. See the consolidated
Milestone F section in docs/02-management/security/phase1-live-activation-plan.md
for the single pending development authorization scope; do not rerun installation.

Offline preparation checks:

```powershell
npx tsx scripts/check-milestone-f.ts
npm run check
npm run test:db-config
npm run test:demo
$env:CI='1'
npm run test:e2e
```

After separate activation approval only, configure .env.local with distinct pooled
DATABASE_URL (unitrally_runtime), DATABASE_URL_AUTH (unitrally_auth_runtime) and
DATABASE_URL_MAIL (unitrally_mail_runtime), BETTER_AUTH_SECRET, BETTER_AUTH_URL,
UNITRALLY_CONTEXT_KEY_ID, UNITRALLY_CONTEXT_KEY, SECURITY_RATE_LIMIT_KEY,
UNITRALLY_DELIVERY_KEYRING and UNITRALLY_DEVELOPMENT_UNTIL. Keep SECURITY_EMAIL_*
unset for the synthetic sink. Keep migration/admin credentials outside the ordinary
application process, preferably in a separate ignored .env.operator.local.
Never overwrite an existing environment file. No operational values are supplied.

Use loopback HTTPS with an already trusted local certificate/key after approval:

```powershell
npm run dev -- --experimental-https --experimental-https-key <private-key-path> --experimental-https-cert <certificate-path>
```

Do not disable TLS certificate verification or Secure cookies, or allow automatic
certificate installation without review. This command alone cannot unlock routes.
The future bound operator-only POST /api/development/inbox accepts a synthetic
recipient and kind (invitation, verification or password-reset as defined by the
route contract); it requires same-origin HTTPS, fresh operator session and lease.
Treat returned capability links as secrets. No public inbox, external mail or
background scheduler is configured. Stop/drain all pools and worker at lease expiry.

### Milestone F2 operator commands (pending authorization)

The existing activation guide now contains the executable F operator and real
Neon-only acceptance sequence. No new installation package is needed.

```powershell
npx tsx scripts/execute-milestone-f.ts --check
npx tsx scripts/accept-neon-development.ts --check
```

Execution/reconciliation uses a separate ignored .env.operator.local with
DATABASE_URL_DIRECT; keep owner credentials out of the ordinary Next.js process.
The approved synthetic acceptance commands, private input shapes and recovery are
in docs/02-management/security/phase1-live-activation-plan.md, Milestone F2 section.
The new playwright.neon.config.ts is opt-in; the default browser suite remains
safe for the disconnected demo. No credentials, keys or approval files are supplied.

## Stitch frontend review

The `feature/stitch-ui-redesign` branch adapts the existing
[UnitRally Stitch project](https://stitch.withgoogle.com/projects/6677561350982159393)
into the existing React application. The latest founder instruction selects lime
#D6F54A, cream #FFFBEF, charcoal #22291E and locally served Geist. This does not
change approved business policies or activate any service.

Run `npm run dev` and open http://127.0.0.1:3000/dashboard.

- `/dashboard`: counts and setup attention derived from the shared synthetic
  building repository, searchable portfolio and session activity. Staff totals
  are not fabricated from the separate staff fixture.
- `/buildings`, `/buildings/new`, `/buildings/[id]`, and building block/floor/unit
  sections: existing validated in-memory creation/editing, desktop directory
  table, mobile cards, optional blocks and mandatory floors.
- `/floors/[id]` and `/units`: floor grid, building/floor filtering, sorting,
  pagination, unit details and create/edit dialogs using shared validation.
- `/building-integration-demo`: deliberately separate typed-contract fixture for
  archive/restore, optimistic conflicts, positive optional area and lifecycle
  workflows. It is not the same state as the lightweight building demo.
- `/staff-demo`: existing invitation, assignment, suspension/revocation and profile
  contracts with directory, invitations and role sections. The fixture does not
  send mail or approve role defaults. `/operations-demo` retains the existing
  Company Admin, delegated manager and restricted-staff permission fixtures.
- `/activity`: only changes made in the lightweight building-demo session;
  privileged database audit browsing remains unavailable.
- `/settings/company|workspace|profile|account|access`: local presentation and
  demo preferences only. No company, identity or credential update is submitted.
- `/login`, `/activate`, `/reset-password`, `/forgot-password`,
  `/invitation-expired`, `/access-denied` and `/session-expired`: shared auth
  presentation. Existing server activation checks remain authoritative. Disabled
  sign-in/recovery controls cannot submit requests while activation is absent.

Demo records are synthetic, held in memory, and reset on refresh. The secure
`/secure/*` routes retain their current server services and fail-closed behavior.
No Neon write or live acceptance was performed for this redesign. The documented
`token_roles` / PUBLIC TEMP activation blocker remains unresolved.

### Protected frontend/service integration

After separately authorized F2 activation, sign in at `/login`, then enter the
administrator-supplied company UUID at `/secure`. `/secure/access` verifies current
membership and supplies permission-scoped navigation. A company reference is a
selection, never proof of authorization. Every Server Action rechecks the fresh
session, scope and database security boundary.

| Protected screen                                                                | Existing typed backend contract                                                        |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `/secure/buildings` (building/block/floor/unit, details, edit, archive/restore) | `listBuildings` / `mutateBuilding`, building service, restricted PostgreSQL repository |
| `/secure/team` (profiles, invitations, assignments, revocation)                 | `listStaff` / `changeStaff`, staff service, restricted PostgreSQL repository           |
| `/secure/dashboard` (executive/property views and drilldowns)                   | `getDashboard`, restricted overview query                                              |
| `/secure/access`                                                                | verified `self_access()` projection; no client role inference                          |
| `/login`, `/activate`, `/reset-password`                                        | existing Better Auth and guarded onboarding handlers                                   |

`/dashboard`, `/buildings`, `/units`, `/floors/*`, `/activity`, `/settings/*`,
`/staff-demo`, `/operations-demo` and `/building-integration-demo` remain explicit
synthetic workspaces. Operational activity has no approved live audience/read API;
profile/company/preferences writes have no implemented live service. These remain
demo-only rather than exposing privileged audit records or inventing endpoints.

Safe offline acceptance preparation: `npx tsx scripts/accept-neon-development.ts --check`.
This does not connect to Neon or execute acceptance. The outstanding external
confirmation is that no `token_roles` consumer depends on database PUBLIC TEMP on
the confirmed development target. Do not run F2 on assumptions about disconnected
provider consumers, change provider roles, or run Package B.

# Phase 2 local review

Phase 1 Neon activation remains deferred after COMMIT SQLSTATE XX000; this work
does not retry activation. Run `npm run dev` and open
`http://127.0.0.1:3000/residents-demo`, `/owners-demo` or `/occupancy-demo`.
These share synthetic in-memory changes during client navigation and reset on
refresh. No database credentials are required. Demo role selectors are fixtures,
not production authorization. The secure resident route and API fail closed.

The founder confirmed one household per unit with multiple members. The UI supports
person profiles, owner periods, household move-in/out, history and scoped counts.
Dates use half-open periods: the end date is the first day no longer occupying.
Ownership is separate from residence. No identity documents or financial clearance
are implied. See `docs/01-phases/PHASE_02_RESIDENTS_OCCUPANCY.md` for pending policies.

Offline SQL regeneration: `npx tsx scripts/generate-phase2-candidate.ts`.
This writes only `db/phase2-candidates`; it does not connect or migrate. Review its
deny-only security overlay before any future activation. Live use still requires
approved Phase 2 permissions/PII access, a trusted transactional identity provider,
RLS/security helpers, cross-module archive guards and separately authorized migrations.

## Phase 3 synthetic billing review

From a checkout containing Phase 3, run `npm run dev` and open
`http://127.0.0.1:3000/billing-demo`. No .env.local or Neon connection is required.
Configure a fixed charge; select a month and units; preview/generate drafts; issue
explicitly; record pending evidence; switch to Demo reviewer; verify, allocate and
post; view/print a watermarked demo receipt. Partial/final payments and full posting
reversal retain history. Data resets on refresh. No real funds move.

Offline candidate generation: `npx tsx scripts/generate-phase3-candidate.ts`.
Do not apply it. Live billing remains disabled pending financial policies, trusted
Phase 3 authorization/RLS/audit integration and separately authorized migrations.
Full scope, counting rules and pending policies:
`docs/01-phases/PHASE_03_BILLING_COLLECTIONS.md`.
