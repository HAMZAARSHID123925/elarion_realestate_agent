import { createHash } from "node:crypto";
import { compilePhase1Activation } from "../phase1-activation-plan";
import {
  loadPackage,
  tableNames,
  type QueryClient,
} from "./phase1-migration-package";
import { SecurityExecutionError } from "./milestone-a-execution";
import { runtimeDataBoundaryCheck } from "../../src/lib/db/security";
import { authDataBoundaryCheck } from "../../src/server/auth/environment";

export const activationIdentity = `SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch,current_setting('server_version_num')::integer AS version`;
export async function assertFoundation(c: QueryClient) {
  const tables = (
    await c.query(
      "SELECT n.nspname||'.'||c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' ORDER BY name",
    )
  ).rows;
  if (
    JSON.stringify(tables.map((t) => t.name)) !== JSON.stringify(tableNames) ||
    tables.some((t) => t.rls !== true || t.force_rls !== true)
  )
    throw new Error("Foundation inventory drift");
  const state = (
    await c.query(
      "SELECT (SELECT count(*)::int FROM pg_roles WHERE rolname LIKE 'unitrally_%') AS roles,(SELECT count(*)::int FROM pg_roles WHERE rolname='unitrally_runtime' AND NOT(rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)) AS safe_roles,(SELECT count(*)::int FROM pg_policies WHERE schemaname IN ('public','unitrally_auth')) AS policies",
    )
  ).rows;
  if (
    state.length !== 1 ||
    state[0]?.roles !== 1 ||
    state[0]?.safe_roles !== 1 ||
    state[0]?.policies !== 0
  )
    throw new Error("Foundation role/policy drift");
  for (const name of tableNames) {
    const [schema, table] = name.split(".");
    if (!schema || !table || !/^[a-z_]+$/.test(schema + table))
      throw new Error();
    const rows = (
      await c.query(
        `SELECT count(*)::int AS records FROM "${schema}"."${table}"`,
      )
    ).rows;
    if (rows.length !== 1 || rows[0]?.records !== 0)
      throw new Error("Existing application records require review");
  }
  const journal = (
    await c.query(
      "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
    )
  ).rows;
  if (
    JSON.stringify(journal.map((r) => r.hash)) !==
    JSON.stringify(loadPackage().migrations.map((m) => m.sha256))
  )
    throw new Error("Foundation journal drift");
}
export async function baselineFingerprint(c: QueryClient) {
  const databaseACL = (
    await c.query(
      "SELECT datacl::text AS acl FROM pg_database WHERE datname=current_database()",
    )
  ).rows;
  const schemas = (
    await c.query(
      "SELECT nspname,pg_get_userbyid(nspowner) AS owner,nspacl::text AS acl FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema' ORDER BY nspname",
    )
  ).rows;
  const defaults = (
    await c.query(
      "SELECT r.rolname,coalesce(n.nspname,'global') AS schema,d.defaclobjtype::text AS type,d.defaclacl::text AS acl FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3",
    )
  ).rows;
  const memberships = (
    await c.query(
      "SELECT r.rolname AS granted_role,m.rolname AS member,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member WHERE r.rolname LIKE 'unitrally_%' OR m.rolname LIKE 'unitrally_%' ORDER BY 1,2",
    )
  ).rows;
  return createHash("sha256")
    .update(JSON.stringify({ databaseACL, schemas, defaults, memberships }))
    .digest("hex");
}
export const providerEvidence = `SELECT jsonb_build_object('defaults',(SELECT coalesce(jsonb_agg(jsonb_build_array(r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype::text,d.defaclacl::text) ORDER BY r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype),'[]'::jsonb) FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace WHERE r.rolname !~ '^unitrally_'), 'roles',(SELECT jsonb_agg(jsonb_build_array(rolname,rolsuper,rolbypassrls,rolinherit,rolcanlogin,rolcreaterole,rolcreatedb) ORDER BY rolname) FROM pg_roles WHERE rolname IN ('cloud_admin','neon_service','neondb_owner','neon_superuser'))) AS evidence`;
export const activationPostconditions = `SELECT
(SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND (n.nspname IN ('public','unitrally_auth','unitrally_security','unitrally_onboarding','unitrally_staff') OR (n.nspname='drizzle' AND c.relname='security_activation_batches')) AND c.relrowsecurity AND c.relforcerowsecurity) AS forced_tables,
(SELECT count(*)::int FROM pg_roles WHERE rolname LIKE 'unitrally_%' AND NOT(rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)) AS restricted_roles,
(SELECT count(*)::int FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'unitrally_%') AND 0=ANY(p.polroles)) AS public_policies,
(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security') AS security_functions,
(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_buildings') AS building_functions,
(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_staff') AS staff_functions,
(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE n.nspname IN ('unitrally_security','unitrally_buildings','unitrally_staff') AND a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute,
(SELECT jsonb_agg(jsonb_build_array(package_id,content_sha256,target,foundation_hashes) ORDER BY package_id) FROM drizzle.security_activation_batches) AS history`;

function assertIdentity(rows: Record<string, unknown>[]) {
  const { target } = compilePhase1Activation().plan,
    r = rows.length === 1 ? rows[0] : null;
  if (
    !r ||
    Object.entries(target).some(([k, v]) => r[k] !== v) ||
    r.session_operator !== target.operator ||
    typeof r.version !== "number" ||
    r.version < 180000 ||
    r.version >= 190000
  )
    throw new Error("Target mismatch");
}
export async function verifyActivation(c: QueryClient) {
  const { plan } = compilePhase1Activation(),
    p = (await c.query(activationPostconditions)).rows;
  const expected = {
    forced_tables: 30,
    restricted_roles: 8,
    public_policies: 0,
    security_functions: 16,
    building_functions: 4,
    staff_functions: 10,
    public_execute: 0,
  };
  if (
    p.length !== 1 ||
    Object.entries(expected).some(([k, v]) => p[0]?.[k] !== v)
  )
    throw new Error("Security postconditions mismatch");
  const history = p[0]?.history;
  const hashes = new Map([
    [
      "PHASE1_MILESTONE_A",
      createHash("sha256")
        .update(
          plan.files
            .slice(0, 4)
            .map((f) => f.sha256)
            .join("\n"),
        )
        .digest("hex"),
    ],
    ["PHASE1_MILESTONE_B", plan.files[4]!.sha256],
    ["PHASE1_MILESTONE_C", plan.files[5]!.sha256],
    ["PHASE1_FINAL_ACTIVATION", plan.bundleHash],
    ["PHASE1_MILESTONE_E_WORKER", plan.files[6]!.sha256],
  ]);
  if (
    !Array.isArray(history) ||
    history.length !== 5 ||
    history.some(
      (row) =>
        !Array.isArray(row) ||
        row.length !== 4 ||
        hashes.get(row[0]) !== row[1] ||
        !row[2] ||
        typeof row[2] !== "object" ||
        Object.keys(row[2]).length !== 3 ||
        row[2].branch !== plan.target.branch ||
        row[2].project !== plan.target.project ||
        row[2].database !== plan.target.database ||
        JSON.stringify(row[3]) !==
          JSON.stringify(loadPackage().migrations.map((m) => m.sha256)),
    )
  )
    throw new Error("Activation history mismatch");
  for (const query of [
    runtimeDataBoundaryCheck.replaceAll("CURRENT_USER", "'unitrally_runtime'"),
    authDataBoundaryCheck.replaceAll(
      "CURRENT_USER",
      "'unitrally_auth_runtime'",
    ),
  ]) {
    const rows = (await c.query(query)).rows;
    if (rows.length !== 1 || rows[0]?.exposed !== 0)
      throw new Error("Data boundary mismatch");
  }
  const mail = (
    await c.query(
      `SELECT count(*)::int AS exposed FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND (has_table_privilege('unitrally_mail_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege('unitrally_mail_runtime',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))`,
    )
  ).rows;
  if (mail.length !== 1 || mail[0]?.exposed !== 0)
    throw new Error("Mail data boundary mismatch");
  const unsafe = (
    await c.query(
      `SELECT count(*)::int AS unsafe FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('unitrally_security','unitrally_buildings','unitrally_staff') AND (NOT p.prosecdef OR NOT coalesce('search_path=pg_catalog, pg_temp'=ANY(p.proconfig),false) OR (n.nspname='unitrally_staff' AND pg_get_userbyid(p.proowner)<>'unitrally_staff_owner') OR (n.nspname='unitrally_buildings' AND pg_get_userbyid(p.proowner)<>'unitrally_building_owner'))`,
    )
  ).rows;
  if (unsafe.length !== 1 || unsafe[0]?.unsafe !== 0)
    throw new Error("Unsafe function owner/search path");
  const roles = (
    await c.query(
      "SELECT count(*)::int AS unsafe FROM pg_roles r WHERE r.rolname LIKE 'unitrally_%' AND (r.rolname NOT IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner','unitrally_access_owner','unitrally_onboarding_owner','unitrally_building_owner','unitrally_staff_owner','unitrally_mail_runtime') OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid))",
    )
  ).rows;
  if (roles.length !== 1 || roles[0]?.unsafe !== 0)
    throw new Error("Unexpected restricted role/membership");
}

/** No automatic retry. The operator adapter must verify direct TLS/channel binding
 * before calling this core. Approval records cannot substitute for human approval. */
export async function executePhase1Activation(
  c: QueryClient,
  approval: {
    bundleHash: string;
    sqlHash: string;
    reference: string;
    baseline: string;
    approvedAt: string;
  },
) {
  const { plan, sql } = compilePhase1Activation();
  if (
    approval.bundleHash !== plan.bundleHash ||
    approval.sqlHash !== createHash("sha256").update(sql).digest("hex") ||
    approval.baseline !==
      "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83" ||
    !approval.reference.trim() ||
    !Number.isFinite(Date.parse(approval.approvedAt))
  )
    throw new SecurityExecutionError("NOT_STARTED");
  let begun = false,
    committing = false;
  try {
    await c.query("BEGIN READ ONLY");
    begun = true;
    await assertIdentity((await c.query(activationIdentity)).rows);
    if ((await baselineFingerprint(c)) !== approval.baseline) throw new Error();
    await assertFoundation(c);
    const journal = (
      await c.query(
        "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
      )
    ).rows;
    if (
      JSON.stringify(journal.map((r) => r.hash)) !==
      JSON.stringify(loadPackage().migrations.map((m) => m.sha256))
    )
      throw new Error();
    const existing = (
      await c.query(
        "SELECT count(*)::int AS tables FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",
      )
    ).rows;
    if (existing.length !== 1 || existing[0]?.tables !== 22) throw new Error();
    const before = (await c.query(providerEvidence)).rows;
    if (before.length !== 1 || !before[0]?.evidence) throw new Error();
    await c.query("ROLLBACK");
    begun = false;
    begun = true;
    await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='30s'");
    // Block data changes across the final baseline check and installation. These
    // are migration-owner locks, never available to ordinary application code.
    await c.query(
      "LOCK TABLE " +
        tableNames
          .map((name) =>
            name
              .split(".")
              .map((part) => '"' + part + '"')
              .join("."),
          )
          .join(",") +
        " IN ACCESS EXCLUSIVE MODE",
    );
    assertIdentity((await c.query(activationIdentity)).rows);
    if ((await baselineFingerprint(c)) !== approval.baseline) throw new Error();
    await assertFoundation(c);
    await c.query(sql.replace(/^BEGIN ISOLATION LEVEL READ COMMITTED;\n/, ""));
    await verifyActivation(c);
    const after = (await c.query(providerEvidence)).rows;
    if (JSON.stringify(before) !== JSON.stringify(after))
      throw new Error("Provider drift");
    committing = true;
    await c.query("COMMIT");
    return { status: "COMMITTED" as const, bundleHash: plan.bundleHash };
  } catch {
    let rolled = false;
    if (begun)
      try {
        await c.query("ROLLBACK");
        rolled = true;
      } catch {
        /* unknown */
      }
    throw new SecurityExecutionError(
      committing || (begun && !rolled)
        ? "UNKNOWN"
        : begun
          ? "ROLLED_BACK"
          : "NOT_STARTED",
    );
  }
}

/** Independent SELECT-only uncertain-commit reconciliation. Never retries/writes. */
export async function reconcileActivation(c: QueryClient) {
  await c.query("BEGIN READ ONLY");
  try {
    assertIdentity((await c.query(activationIdentity)).rows);
    const exists = (
      await c.query(
        "SELECT to_regclass('drizzle.security_activation_batches') IS NOT NULL AS installed",
      )
    ).rows;
    if (exists.length !== 1) throw new Error();
    if (exists[0]?.installed === true) {
      await verifyActivation(c);
      return { status: "MATCHING_INSTALLATION" as const };
    }
    if (
      (await baselineFingerprint(c)) ===
      "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83"
    ) {
      await assertFoundation(c);
      return { status: "FOUNDATION_BASELINE" as const };
    }
    throw new Error();
  } finally {
    await c.query("ROLLBACK");
  }
}
