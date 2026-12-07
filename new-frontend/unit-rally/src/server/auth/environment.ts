import { readConnectionOptions } from "../../lib/db/environment";
import { deniedCapabilities } from "../../lib/db/security";
/** Configuration preparation only. No fallback, pool, provider or network access. */
export function readAuthConnectionOptions(
  env: Readonly<Record<string, string | undefined>>,
) {
  if (!env.DATABASE_URL_AUTH?.trim())
    throw new Error(
      "Missing DATABASE_URL_AUTH; restricted Auth activation is pending",
    );
  const options = readConnectionOptions(
    { DATABASE_URL: env.DATABASE_URL_AUTH },
    "application",
  );
  if (options.user !== "unitrally_auth_runtime")
    throw new Error(
      "Auth database access requires the dedicated non-owner role",
    );
  return options;
}
export function assertAuthRole(rows: unknown) {
  const r = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
  if (
    !r ||
    typeof r !== "object" ||
    Object.keys(r).length !== deniedCapabilities.length + 2 ||
    r.current_role !== "unitrally_auth_runtime" ||
    r.session_role !== "unitrally_auth_runtime" ||
    deniedCapabilities.some((key) => !Object.hasOwn(r, key) || r[key] !== false)
  ) {
    throw new Error("Restricted Auth database role verification failed");
  }
}

/** Effective table/column privileges outside the four Auth models must deny. */
export const authDataBoundaryCheck = `SELECT count(*)::int AS exposed
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema'
AND NOT(n.nspname='unitrally_auth' AND c.relname IN ('user','session','account','verification'))
AND (pg_catalog.has_table_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR pg_catalog.has_any_column_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))`;
