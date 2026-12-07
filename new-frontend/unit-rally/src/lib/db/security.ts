export function assertTransport(
  tlsAuthorized: boolean,
  bindingRequired: boolean,
  selectedMechanism: string | undefined,
) {
  if (
    !tlsAuthorized ||
    (bindingRequired && selectedMechanism !== "SCRAM-SHA-256-PLUS")
  )
    throw new Error(
      "Database transport verification failed. No application queries permitted.",
    );
}

export const deniedCapabilities = [
  "replication",
  "database_create",
  "database_temp",
  "superuser",
  "bypass_rls",
  "create_role",
  "create_database",
  "inherits",
  "database_owner",
  "privileged_membership",
  "owns_objects",
  "role_settings",
  "schema_create",
] as const;
export type RuntimeRoleState = Record<
  (typeof deniedCapabilities)[number],
  boolean
> & {
  current_role: string;
  session_role: string;
};

/** Validate untrusted driver evidence, not just its compile-time declaration. */
export function assertRestrictedRole(
  rows: unknown,
): asserts rows is [RuntimeRoleState] {
  const state = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
  if (
    !state ||
    typeof state !== "object" ||
    Object.keys(state).length !== deniedCapabilities.length + 2 ||
    !Object.hasOwn(state, "current_role") ||
    !Object.hasOwn(state, "session_role") ||
    state.current_role !== "unitrally_runtime" ||
    state.session_role !== "unitrally_runtime" ||
    deniedCapabilities.some(
      (key) => !Object.hasOwn(state, key) || state[key] !== false,
    )
  )
    throw new Error(
      "Runtime role evidence is missing, ambiguous or elevated. Access denied.",
    );
}

export const runtimeRoleCheck = `SELECT CURRENT_USER AS current_role, SESSION_USER AS session_role,
r.rolsuper AS superuser, r.rolbypassrls AS bypass_rls, r.rolinherit AS inherits,
r.rolreplication AS replication, pg_catalog.has_database_privilege(r.oid,d.oid,'CREATE') AS database_create,
pg_catalog.has_database_privilege(r.oid,d.oid,'TEMPORARY') AS database_temp,
r.rolcreaterole AS create_role, r.rolcreatedb AS create_database,
(d.datdba=r.oid) AS database_owner,
EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid) AS privileged_membership,
EXISTS(SELECT 1 FROM pg_catalog.pg_shdepend s
 WHERE s.refclassid='pg_catalog.pg_authid'::pg_catalog.regclass AND s.refobjid=r.oid AND s.deptype='o') AS owns_objects,
EXISTS(SELECT 1 FROM pg_catalog.pg_db_role_setting s WHERE s.setrole=r.oid) AS role_settings,
EXISTS(SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema')
 AND pg_catalog.has_schema_privilege(r.oid,n.oid,'CREATE')) AS schema_create
FROM pg_catalog.pg_roles r JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
WHERE r.rolname=CURRENT_USER`;

/** Ordinary runtime may read only hierarchy tables, always under FORCE RLS;
 * consequential mutations are narrowly granted, fixed security RPCs. */
export const runtimeDataBoundaryCheck = `SELECT count(*)::int AS exposed FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
AND (
 (NOT(n.nspname='public' AND c.relname IN ('properties','blocks','floors','units'))
 AND (pg_catalog.has_table_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR pg_catalog.has_any_column_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 OR (n.nspname='public' AND c.relname IN ('properties','blocks','floors','units') AND
 (NOT c.relrowsecurity OR NOT c.relforcerowsecurity OR pg_catalog.has_table_privilege(CURRENT_USER,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR pg_catalog.has_any_column_privilege(CURRENT_USER,c.oid,'INSERT,UPDATE,REFERENCES'))))`;
export function assertRuntimeDataBoundary(rows: unknown) {
  if (
    !Array.isArray(rows) ||
    rows.length !== 1 ||
    !rows[0] ||
    Object.keys(rows[0]).length !== 1 ||
    rows[0].exposed !== 0
  )
    throw new Error("Unexpected runtime data privileges; access denied");
}

export interface VerificationClient {
  query(text: string): Promise<{ rows: unknown[] }>;
  release(destroy?: boolean): void;
}

/** No caller-supplied SQL or handle escapes this fixed, read-only probe. */
export async function verifyRuntimeConnection(
  acquire: () => Promise<VerificationClient>,
  verifyTransport: (client: VerificationClient) => void,
) {
  let client: VerificationClient | undefined;
  let failed = true;
  try {
    client = await acquire();
    verifyTransport(client);
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL search_path = pg_catalog, pg_temp");
    assertRestrictedRole((await client.query(runtimeRoleCheck)).rows);
    const result = await client.query("SELECT 1 AS connected");
    if (
      result.rows.length !== 1 ||
      (result.rows[0] as { connected?: unknown })?.connected !== 1
    )
      throw new Error("Missing connectivity evidence");
    await client.query("COMMIT");
    failed = false;
    return { connected: true as const };
  } catch {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* Destroy even if rollback fails. */
      }
    }
    throw new Error(
      "Runtime database verification failed; access denied. Details suppressed.",
    );
  } finally {
    client?.release(failed);
  }
}
