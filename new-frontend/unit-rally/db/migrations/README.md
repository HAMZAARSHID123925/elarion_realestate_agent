# Reviewed migrations

P1-T03F corrects trusted-extension ownership: 0001 no longer revokes bootstrap-owned
extension-function ACLs. It retains private extension-schema denial. The runner
verifies exact btree_gist membership/ownership/invoker functions and denies unrelated
or exposed application functions. PostgreSQL 18.6 non-superuser tests replace the
old superuser-only fixture. Current hashes remain PROPOSED_NOT_APPROVED; review the
updated approval package before any separately authorized execution.

P1-T03D supersedes the original candidate contents. Exact SHA-256 values are in
phase1-package.json (PROPOSED_NOT_APPROVED); the original two journal tags/timestamps
are retained because neither file was applied. 0001 now includes a private btree_gist
installation and temporal grant exclusions in addition to deny-only hardening.
See docs/02-management/security/phase1-migration-approval-package.md for contracts,
execution scope, explicit approval gate and reconciliation. The prepared operator
runner is scripts/phase1-migrations.ts; its default --plan is offline. Tracking
initialization and both candidates must share ONE transaction. Never run stock
Drizzle migrate/push or apply either SQL file independently. No execution is approved.

P1-T03B contains OFFLINE REVIEW CANDIDATES, never applied to Neon:

- 0000_p1_foundation_candidate.sql: 22 Auth/access/hierarchy/audit tables with constraints and ENABLE RLS.
- 0001_p1_security_deny_candidate.sql: FORCE RLS, runtime/PUBLIC privilege denial and append-only audit triggers.

The custom second migration is not captured by Drizzle table snapshots; review it
separately and execute both only within one explicitly approved guarded transaction.
No usable Auth/runtime policies or grants are provided; all access stays disabled.
See docs/02-management/security/phase1-auth-schema-preparation.md for open gates.
Generate SQL offline with `npm run db:generate`, then review SQL and snapshots.
Generation does not apply SQL. Never use Drizzle push as a shortcut.

No npm apply/reset command is provided. First remote schema write requires explicit
approval of the verified disposable Neon branch/database and exact SQL. Migration
connections use DATABASE_URL_DIRECT with a separate migration identity; application
connections use DATABASE_URL with a non-owner NOBYPASSRLS role. Neither identity
nor branch is provisioned by this repository.
