# Database integration boundary

P1-T02 prepares a lazy server-only Drizzle/pg infrastructure factory. No route uses
it. P1-T03B prepares an offline schema and deny-only migrations; none is applied
and no Neon connection is attempted by that preparation. Never import
this boundary into presentation components. Use only the Node runtime.

Ordinary business access must await reviewed non-owner RLS roles and a trusted,
DB-verified transaction identity bridge (Architecture section 4 / DL-P1-022).
The factory alone is not an authorization boundary. DATABASE_URL is pooled runtime
access; DATABASE_URL_DIRECT is reserved for separately approved migration tooling.
See docs/02-management/LOCAL_DATABASE.md for target verification and write gates.
