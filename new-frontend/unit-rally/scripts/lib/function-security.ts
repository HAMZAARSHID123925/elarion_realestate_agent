import type { QueryClient } from "./phase1-migration-package";

/** No writes. Extension membership AND ownership are required for the exception. */
export async function verifyFunctionSecurity(c: QueryClient) {
  const extension = (
    await c.query(`SELECT e.extname,e.extversion,n.nspname AS schema,
    pg_catalog.pg_get_userbyid(e.extowner) AS owner,e.extrelocatable AS relocatable,
    (SELECT count(*)::int FROM pg_catalog.pg_depend d WHERE d.refclassid='pg_catalog.pg_extension'::regclass AND d.refobjid=e.oid AND d.classid='pg_catalog.pg_proc'::regclass AND d.deptype='e') AS functions
    FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='btree_gist'`)
  ).rows;
  if (
    extension.length !== 1 ||
    extension[0]?.extname !== "btree_gist" ||
    extension[0]?.extversion !== "1.8" ||
    extension[0]?.schema !== "unitrally_extensions" ||
    extension[0]?.owner !== "neondb_owner" ||
    extension[0]?.relocatable !== true ||
    extension[0]?.functions !== 212
  )
    throw new Error("Extension identity/membership inventory mismatch");
  const boundary = (
    await c.query(`SELECT n.oid FROM pg_catalog.pg_namespace n WHERE n.nspname='unitrally_extensions' AND (
    pg_catalog.pg_get_userbyid(n.nspowner)<>'neondb_owner' OR
    pg_catalog.has_schema_privilege('unitrally_runtime',n.oid,'USAGE') OR pg_catalog.has_schema_privilege('unitrally_runtime',n.oid,'CREATE') OR
    EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(n.nspacl,pg_catalog.acldefault('n',n.nspowner))) a WHERE a.grantee<>n.nspowner))`)
  ).rows;
  if (boundary.length) throw new Error("Extension schema is not private");
  const memberships = (
    await c.query(
      "SELECT roleid FROM pg_catalog.pg_auth_members WHERE member=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='unitrally_runtime')",
    )
  ).rows;
  if (memberships.length)
    throw new Error("Runtime can assume/inherit another role");
  const unsafe = (
    await c.query(`SELECT p.oid FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    JOIN pg_catalog.pg_roles owner ON owner.oid=p.proowner
    JOIN pg_catalog.pg_language lang ON lang.oid=p.prolang
    LEFT JOIN pg_catalog.pg_depend d ON d.classid='pg_catalog.pg_proc'::regclass AND d.objid=p.oid AND d.refclassid='pg_catalog.pg_extension'::regclass AND d.deptype='e'
    LEFT JOIN pg_catalog.pg_extension e ON e.oid=d.refobjid
    WHERE (n.nspname IN ('public','unitrally_auth','unitrally_extensions','drizzle') OR e.extname='btree_gist') AND NOT COALESCE((
      (e.extname='btree_gist' AND e.extversion='1.8' AND n.nspname='unitrally_extensions'
       AND p.proowner=10 AND owner.rolsuper AND NOT p.prosecdef AND lang.lanname='c'
       AND NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
          WHERE a.grantee NOT IN (0,p.proowner) OR a.privilege_type<>'EXECUTE' OR a.is_grantable))
      OR
      (d.objid IS NULL AND n.nspname IN ('public','unitrally_auth','drizzle')
       AND owner.rolname='neondb_owner' AND NOT p.prosecdef
       AND NOT pg_catalog.has_function_privilege('unitrally_runtime',p.oid,'EXECUTE')
       AND NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a WHERE a.grantee<>p.proowner))
    ),false)`)
  ).rows;
  if (unsafe.length)
    throw new Error(
      "Unreviewed function ownership/membership/privilege exposure",
    );
  const audit = (
    await c.query(
      "SELECT p.oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='reject_audit_mutation' AND p.pronargs=0 AND p.prorettype='pg_catalog.trigger'::regtype AND p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp']::text[]",
    )
  ).rows;
  if (audit.length !== 1)
    throw new Error("Required safe audit function missing");
}
