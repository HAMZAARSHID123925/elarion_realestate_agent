import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { verifyFunctionSecurity } from "./function-security";

export interface QueryClient {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}
export class MigrationOutcomeError extends Error {}
export const target = {
  project: "damp-sun-42828904",
  branch: "br-solitary-dawn-b400xlnv",
  database: "neondb",
  operator: "neondb_owner",
} as const;
export const tableNames = [
  "audit_events",
  "blocks",
  "companies",
  "company_memberships",
  "delegation_allowed_permissions",
  "delegation_allowed_roles",
  "delegation_authorities",
  "floors",
  "invitation_grants",
  "invitations",
  "membership_roles",
  "permissions",
  "profiles",
  "properties",
  "provisioning_requests",
  "role_permissions",
  "roles",
  "units",
]
  .map((name) => "public." + name)
  .concat(
    ["account", "session", "user", "verification"].map(
      (name) => "unitrally_auth." + name,
    ),
  )
  .sort();
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export function loadPackage() {
  const root = new URL("../../", import.meta.url);
  const manifest = JSON.parse(
    readFileSync(new URL("db/migrations/phase1-package.json", root), "utf8"),
  ) as {
    status: string;
    migrations: { tag: string; when: number; sha256: string }[];
  };
  const journal = JSON.parse(
    readFileSync(new URL("db/migrations/meta/_journal.json", root), "utf8"),
  ) as { entries: { idx: number; tag: string; when: number }[] };
  if (
    manifest.status !== "PROPOSED_NOT_APPROVED" ||
    manifest.migrations.length !== 2 ||
    journal.entries.length !== 2
  )
    throw new Error("Unexpected candidate package");
  const migrations = manifest.migrations.map((entry, index) => {
    const journalEntry = journal.entries[index];
    if (
      entry.tag !==
        ["0000_p1_foundation_candidate", "0001_p1_security_deny_candidate"][
          index
        ] ||
      journalEntry?.idx !== index ||
      journalEntry.tag !== entry.tag ||
      journalEntry.when !== entry.when
    )
      throw new Error("Journal mismatch");
    const sql = readFileSync(
      new URL("db/migrations/" + entry.tag + ".sql", root),
      "utf8",
    );
    if (digest(sql) !== entry.sha256)
      throw new Error("Candidate hash mismatch");
    return { ...entry, sql };
  });
  return {
    target,
    migrations,
    batchHash: digest(
      JSON.stringify({
        target,
        migrations: migrations.map(({ tag, when, sha256 }) => ({
          tag,
          when,
          sha256,
        })),
      }),
    ),
  };
}
export type MigrationPackage = ReturnType<typeof loadPackage>;
export function requireApproval(approval: unknown, pkg: MigrationPackage) {
  demand(
    pkg.migrations.length === 2 &&
      pkg.migrations.every((m) => digest(m.sql) === m.sha256) &&
      pkg.batchHash ===
        digest(
          JSON.stringify({
            target,
            migrations: pkg.migrations.map(({ tag, when, sha256 }) => ({
              tag,
              when,
              sha256,
            })),
          }),
        ),
    "Package payload changed after review",
  );
  if (!approval || typeof approval !== "object")
    throw new Error("Explicit approval record required");
  const record = approval as Record<string, unknown>;
  if (
    record.confirmation !== "EXECUTE DENY-ONLY P1 SCHEMA" ||
    record.batchHash !== pkg.batchHash ||
    JSON.stringify(record.target) !== JSON.stringify(target) ||
    typeof record.approvedBy !== "string" ||
    !record.approvedBy.trim() ||
    typeof record.approvedAt !== "string" ||
    !Number.isFinite(Date.parse(record.approvedAt))
  )
    throw new Error("Approval does not match exact package/target");
}
function demand(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function rows(c: QueryClient, sql: string, values?: unknown[]) {
  return (await c.query(sql, values)).rows;
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Catalog queries only. No DDL, role changes, grants, or automatic remediation. */
export async function preflight(c: QueryClient) {
  const identity = await rows(
    c,
    "SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch,current_setting('server_version_num')::int AS version,current_setting('standard_conforming_strings') AS strings",
  );
  const i = identity[0];
  demand(
    identity.length === 1 &&
      i?.database === target.database &&
      i.operator === target.operator &&
      i.session_operator === target.operator &&
      i.project === target.project &&
      i.branch === target.branch &&
      Number(i.version) >= 180000 &&
      Number(i.version) < 190000 &&
      i.strings === "on",
    "Target/operator/version mismatch",
  );
  const locale = await rows(
    c,
    "SELECT datcollate,datctype,datlocprovider FROM pg_database WHERE datname=current_database()",
  );
  demand(
    locale.length === 1 &&
      locale[0]?.datcollate === "C.UTF-8" &&
      locale[0]?.datctype === "C.UTF-8" &&
      locale[0]?.datlocprovider === "b",
    "Unreviewed database collation",
  );
  const role = await rows(
    c,
    "SELECT rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname='unitrally_runtime'",
  );
  demand(
    role.length === 1 &&
      Object.keys(role[0]!).length === 7 &&
      [
        "rolcanlogin",
        "rolsuper",
        "rolinherit",
        "rolcreaterole",
        "rolcreatedb",
        "rolreplication",
        "rolbypassrls",
      ].every((key) => role[0]![key] === false),
    "Runtime role mismatch",
  );
  const membership = await rows(
    c,
    "SELECT r.rolname AS role,m.rolname AS member,g.rolname AS grantor,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member JOIN pg_roles g ON g.oid=a.grantor WHERE r.rolname='unitrally_runtime' OR m.rolname='unitrally_runtime'",
  );
  demand(
    same(membership, [
      {
        role: "unitrally_runtime",
        member: "neondb_owner",
        grantor: "cloud_admin",
        admin_option: true,
        inherit_option: false,
        set_option: false,
      },
    ]),
    "Runtime membership drift",
  );
  const ownership = await rows(
    c,
    "SELECT count(*)::int AS count FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=(SELECT oid FROM pg_roles WHERE rolname='unitrally_runtime') AND deptype='o'",
  );
  demand(
    ownership.length === 1 && ownership[0]?.count === 0,
    "Runtime owns objects",
  );
  const schemas = await rows(
    c,
    "SELECT nspname FROM pg_namespace WHERE nspname IN ('unitrally_auth','unitrally_extensions','drizzle')",
  );
  demand(
    schemas.length === 0,
    "Existing candidate/tracking schema: reconcile, do not retry",
  );
  const objects = await rows(
    c,
    "SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace UNION ALL SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace UNION ALL SELECT oid FROM pg_type WHERE typnamespace='public'::regnamespace",
  );
  demand(objects.length === 0, "Existing public objects: STOP");
  const extension = await rows(
    c,
    "SELECT name FROM pg_available_extensions WHERE name='btree_gist' AND default_version='1.8' AND installed_version IS NULL",
  );
  demand(extension.length === 1, "btree_gist unavailable/already installed");
  const access = await rows(
    c,
    "SELECT has_database_privilege('unitrally_runtime',current_database(),'CREATE') AS db_create,has_schema_privilege('unitrally_runtime','public','CREATE') AS schema_create,has_database_privilege('unitrally_runtime',current_database(),'TEMP') AS temp,has_database_privilege('unitrally_runtime',current_database(),'CONNECT') AS connect,has_schema_privilege('unitrally_runtime','public','USAGE') AS usage,pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname='public'",
  );
  demand(
    same(access, [
      {
        db_create: false,
        schema_create: false,
        temp: true,
        connect: true,
        usage: true,
        owner: "pg_database_owner",
      },
    ]),
    "Package A/TEMP baseline mismatch",
  );
  const schemaAcl = await rows(
    c,
    "SELECT nspacl::text AS acl FROM pg_namespace WHERE nspname='public'",
  );
  demand(
    same(schemaAcl, [
      {
        acl: "{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner,unitrally_runtime=U/pg_database_owner}",
      },
    ]),
    "Unreviewed public schema ACL",
  );
  const databaseAcl = await rows(
    c,
    "SELECT pg_get_userbyid(datdba) AS owner,datacl::text AS acl FROM pg_database WHERE datname=current_database()",
  );
  demand(
    same(databaseAcl, [
      {
        owner: "neondb_owner",
        acl: "{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner}",
      },
    ]),
    "Unreviewed database ACL/owner",
  );
  const defaults = await rows(
    c,
    "SELECT r.rolname AS creator,coalesce(n.nspname,'global') AS schema,d.defaclobjtype::text AS kind,d.defaclacl::text AS acl FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3",
  );
  demand(
    same(defaults, [
      {
        creator: "cloud_admin",
        schema: "public",
        kind: "S",
        acl: "{neon_superuser=r*w*U*/cloud_admin}",
      },
      {
        creator: "cloud_admin",
        schema: "public",
        kind: "r",
        acl: "{neon_superuser=a*r*w*d*D*m*/cloud_admin}",
      },
      {
        creator: "neondb_owner",
        schema: "global",
        kind: "T",
        acl: "{neondb_owner=U/neondb_owner}",
      },
      {
        creator: "neondb_owner",
        schema: "global",
        kind: "f",
        acl: "{neondb_owner=X/neondb_owner}",
      },
    ]),
    "Default ACL baseline mismatch",
  );
  return invariantSnapshot(c);
}
/** Invariants that this package is forbidden to change. */
export async function invariantSnapshot(c: QueryClient) {
  return {
    roles: await rows(
      c,
      "SELECT rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles ORDER BY rolname",
    ),
    memberships: await rows(
      c,
      "SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members ORDER BY roleid,member,grantor",
    ),
    defaults: await rows(
      c,
      "SELECT defaclrole,defaclnamespace,defaclobjtype,defaclacl::text FROM pg_default_acl ORDER BY defaclrole,defaclnamespace,defaclobjtype",
    ),
    database: await rows(
      c,
      "SELECT datdba,datacl::text FROM pg_database WHERE datname=current_database()",
    ),
    publicSchema: await rows(
      c,
      "SELECT nspowner,nspacl::text FROM pg_namespace WHERE nspname='public'",
    ),
  };
}
export async function postconditions(
  c: QueryClient,
  pkg: MigrationPackage,
  before?: unknown,
) {
  const tables = await rows(
    c,
    "SELECT n.nspname||'.'||c.relname AS name,c.relrowsecurity AS enabled,c.relforcerowsecurity AS forced,pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind IN ('r','p') ORDER BY 1",
  );
  demand(
    same(
      tables.map((r) => r.name),
      tableNames,
    ) &&
      tables.every(
        (r) =>
          r.enabled === true &&
          r.forced === true &&
          r.owner === target.operator,
      ),
    "Table/RLS/ownership postcondition failed",
  );
  const policies = await rows(
    c,
    "SELECT * FROM pg_policies WHERE schemaname IN ('public','unitrally_auth','drizzle')",
  );
  demand(policies.length === 0, "Unexpected RLS policies");
  const exposed = await rows(
    c,
    "SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 'S'::\"char\" ELSE 'r'::\"char\" END,c.relowner))) a WHERE n.nspname IN ('public','unitrally_auth','drizzle') AND c.relkind IN ('r','p','S') AND (a.grantee=0 OR a.grantee=(SELECT oid FROM pg_roles WHERE rolname='unitrally_runtime'))",
  );
  demand(exposed.length === 0, "Unexpected PUBLIC/runtime object grant");
  const constraints = await rows(
    c,
    "SELECT conname FROM pg_constraint WHERE conname IN ('audit_provisioning_company_fk','grant_company_no_overlap','grant_property_no_overlap') ORDER BY conname",
  );
  demand(
    same(
      constraints.map((r) => r.conname),
      [
        "audit_provisioning_company_fk",
        "grant_company_no_overlap",
        "grant_property_no_overlap",
      ],
    ),
    "Missing custom constraints",
  );
  const triggers = await rows(
    c,
    "SELECT tgname FROM pg_trigger WHERE tgrelid='public.audit_events'::regclass AND NOT tgisinternal AND tgenabled='O' ORDER BY tgname",
  );
  demand(
    same(
      triggers.map((r) => r.tgname),
      ["audit_no_truncate", "audit_no_update_delete"],
    ),
    "Audit trigger postcondition failed",
  );
  const privateSchemas = await rows(
    c,
    "SELECT nspname FROM pg_namespace WHERE nspname IN ('unitrally_auth','unitrally_extensions','drizzle') AND (has_schema_privilege('unitrally_runtime',oid,'USAGE') OR has_schema_privilege('unitrally_runtime',oid,'CREATE'))",
  );
  demand(privateSchemas.length === 0, "Private schema exposed");
  await verifyFunctionSecurity(c);
  const trackingFlags = await rows(
    c,
    "SELECT relrowsecurity AS enabled,relforcerowsecurity AS forced FROM pg_class WHERE oid='drizzle.__drizzle_migrations'::regclass",
  );
  demand(
    trackingFlags.length === 1 &&
      trackingFlags[0]?.enabled === true &&
      trackingFlags[0]?.forced === true,
    "Tracking RLS flags mismatch",
  );
  const tracking = await rows(
    c,
    "SELECT hash,created_at::text AS created_at FROM drizzle.__drizzle_migrations ORDER BY created_at",
  );
  demand(
    same(
      tracking,
      pkg.migrations.map((m) => ({
        hash: m.sha256,
        created_at: String(m.when),
      })),
    ),
    "Tracking hashes/order mismatch",
  );
  if (before !== undefined)
    demand(
      same(await invariantSnapshot(c), before),
      "Provider/role/ACL baseline changed",
    );
}

/** Future execution ONLY after separate founder approval; no connection created here. */
export async function executeApprovedPackage(
  c: QueryClient,
  pkg: MigrationPackage,
  approval: unknown,
  expectedBaseline?: unknown,
) {
  requireApproval(approval, pkg);
  let commitSent = false;
  let stage = "locked preflight";
  await c.query("BEGIN READ WRITE");
  try {
    await c.query("SET LOCAL search_path = pg_catalog, pg_temp");
    await c.query("SET LOCAL lock_timeout = '5s'");
    await c.query("SET LOCAL statement_timeout = '60s'");
    const lock = await rows(
      c,
      "SELECT pg_try_advisory_xact_lock(184721,3) AS locked",
    );
    demand(
      lock.length === 1 && lock[0]?.locked === true,
      "Another migration operator is active",
    );
    const before = await preflight(c); // ALL safety checks before the first DDL.
    if (expectedBaseline !== undefined)
      demand(
        same(before, expectedBaseline),
        "Baseline changed since read-only preflight",
      );
    // Drizzle's public CREATE TABLE names are unqualified. Public has no objects
    // and only its trusted owner has CREATE; pg_temp remains explicitly last.
    await c.query("SET LOCAL search_path = public, pg_catalog, pg_temp");
    // Unlike stock migrator, tracking initialization is INSIDE this transaction.
    stage = "tracking initialization";
    await c.query("CREATE SCHEMA drizzle");
    await c.query(
      "REVOKE ALL ON SCHEMA drizzle FROM PUBLIC, unitrally_runtime",
    );
    await c.query(
      "CREATE TABLE drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
    );
    await c.query(
      "ALTER TABLE drizzle.__drizzle_migrations ENABLE ROW LEVEL SECURITY",
    );
    await c.query(
      "ALTER TABLE drizzle.__drizzle_migrations FORCE ROW LEVEL SECURITY",
    );
    await c.query(
      "REVOKE ALL ON TABLE drizzle.__drizzle_migrations FROM PUBLIC, unitrally_runtime",
    );
    await c.query(
      "REVOKE ALL ON SEQUENCE drizzle.__drizzle_migrations_id_seq FROM PUBLIC, unitrally_runtime",
    );
    for (const m of pkg.migrations) {
      stage = m.tag;
      await c.query(m.sql);
      await c.query(
        "INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ($1,$2)",
        [m.sha256, m.when],
      );
    }
    stage = "deny-only postconditions";
    await postconditions(c, pkg, before);
    commitSent = true;
    await c.query("COMMIT");
    return before;
  } catch {
    if (commitSent)
      throw new MigrationOutcomeError(
        "COMMIT OUTCOME UNCERTAIN: close connection and reconcile read-only; never retry automatically",
      );
    try {
      await c.query("ROLLBACK");
    } catch {
      throw new MigrationOutcomeError(
        "ROLLBACK UNCERTAIN: reconcile read-only before any retry",
      );
    }
    throw new Error(
      `Migration rolled back during ${stage}; no automatic retry. Reconcile read-only.`,
    );
  }
}
