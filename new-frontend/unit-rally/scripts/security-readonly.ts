/** Read-only catalog probe. No candidate SQL, grants, schema writes or secrets in output. */
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { createHash } from "node:crypto";
import { readConnectionOptions } from "../src/lib/db/environment";
import { assertTransport } from "../src/lib/db/security";
import {
  target,
  tableNames,
  loadPackage,
} from "./lib/phase1-migration-package";
async function main() {
  if (process.argv.length !== 2) throw new Error("Unsupported arguments");
  process.loadEnvFile(".env.local");
  const options = readConnectionOptions(process.env, "migration");
  if (options.user !== target.operator) throw new Error("Wrong operator");
  const client = new Client({
    ...options,
    options: "-c default_transaction_read_only=on",
    connectionTimeoutMillis: 15000,
    statement_timeout: 15000,
    application_name: "unitrally-security-readonly",
  });
  let selected: string | undefined;
  const connection = client.connection as typeof client.connection & {
    sendSASLInitialResponseMessage(mechanism: string, response: string): void;
  };
  const send = connection.sendSASLInitialResponseMessage.bind(connection);
  connection.sendSASLInitialResponseMessage = (mechanism, response) => {
    selected = mechanism;
    return send(mechanism, response);
  };
  try {
    await client.connect();
    assertTransport(
      (client.connection.stream as TLSSocket).authorized === true,
      options.channelBindingRequired,
      selected,
    );
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL search_path=pg_catalog,pg_temp");
    const identity = (
      await client.query(
        "SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch,current_setting('server_version') AS version,current_setting('transaction_read_only') AS read_only",
      )
    ).rows;
    const i = identity.length === 1 ? identity[0] : undefined;
    if (
      !i ||
      i.database !== target.database ||
      i.operator !== target.operator ||
      i.session_operator !== target.operator ||
      i.project !== target.project ||
      i.branch !== target.branch ||
      i.read_only !== "on"
    )
      throw new Error("Unverified target");
    const tables = (
      await client.query(
        "SELECT n.nspname||'.'||c.relname AS name,c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls,pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' ORDER BY name",
      )
    ).rows;
    const journal = (
      await client.query(
        "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
      )
    ).rows;
    const policies = (
      await client.query(
        "SELECT schemaname,tablename,policyname,roles,cmd FROM pg_policies WHERE schemaname IN ('public','unitrally_auth') ORDER BY schemaname,tablename,policyname",
      )
    ).rows;
    const roles = (
      await client.query(
        "SELECT rolname,rolcanlogin,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls FROM pg_roles WHERE rolname LIKE 'unitrally_%' ORDER BY rolname",
      )
    ).rows;
    const memberships = (
      await client.query(
        "SELECT r.rolname AS granted_role,m.rolname AS member,a.admin_option,a.inherit_option,a.set_option FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member WHERE r.rolname LIKE 'unitrally_%' OR m.rolname LIKE 'unitrally_%' ORDER BY 1,2",
      )
    ).rows;
    const schemas = (
      await client.query(
        "SELECT nspname,pg_get_userbyid(nspowner) AS owner,nspacl::text AS acl FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema' ORDER BY nspname",
      )
    ).rows;
    const defaults = (
      await client.query(
        "SELECT r.rolname,coalesce(n.nspname,'global') AS schema,d.defaclobjtype::text AS type,d.defaclacl::text AS acl FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace ORDER BY 1,2,3",
      )
    ).rows;
    const databaseACL = (
      await client.query(
        "SELECT datacl::text AS acl FROM pg_database WHERE datname=current_database()",
      )
    ).rows;
    const extensions = (
      await client.query(
        "SELECT name,version,trusted,installed FROM pg_available_extension_versions WHERE (name='pgcrypto' AND version='1.4') OR (name='btree_gist' AND version='1.8') ORDER BY name",
      )
    ).rows;
    const installedExtensions = (
      await client.query(
        "SELECT e.extname,e.extversion,n.nspname,pg_get_userbyid(e.extowner) AS owner FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname IN ('pgcrypto','btree_gist') ORDER BY 1",
      )
    ).rows;
    const counts = (
      await client.query(
        'SELECT (SELECT count(*)::int FROM public.companies) AS companies,(SELECT count(*)::int FROM unitrally_auth."user") AS auth_users',
      )
    ).rows;
    const baseline =
      JSON.stringify(tables.map((t) => t.name)) ===
        JSON.stringify(tableNames) &&
      tables.every(
        (t) =>
          t.rls === true && t.force_rls === true && t.owner === target.operator,
      ) &&
      policies.length === 0 &&
      JSON.stringify(journal.map((r) => r.hash)) ===
        JSON.stringify(loadPackage().migrations.map((m) => m.sha256)) &&
      roles.length === 1 &&
      roles[0].rolname === "unitrally_runtime" &&
      Object.entries(roles[0]).every(
        ([key, value]) => key === "rolname" || value === false,
      ) &&
      !schemas.some((s) =>
        [
          "unitrally_security",
          "unitrally_crypto",
          "unitrally_onboarding",
        ].includes(s.nspname),
      ) &&
      counts.length === 1 &&
      counts[0].companies === 0 &&
      counts[0].auth_users === 0;
    const aclFingerprint = createHash("sha256")
      .update(JSON.stringify({ databaseACL, schemas, defaults, memberships }))
      .digest("hex");
    const exactBaseline =
      baseline &&
      aclFingerprint ===
        "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83" &&
      extensions.some(
        (e) =>
          e.name === "pgcrypto" && e.trusted === true && e.installed === false,
      ) &&
      installedExtensions.some(
        (e) =>
          e.extname === "btree_gist" &&
          e.extversion === "1.8" &&
          e.nspname === "unitrally_extensions" &&
          e.owner === target.operator,
      );
    console.log(
      JSON.stringify(
        {
          status: exactBaseline
            ? "FOUNDATION_BASELINE_PASS"
            : "BASELINE_DIFFERS_STOP_ACTIVATION",
          identity: i,
          applicationTables: tables.length,
          allForceRLS: tables.every((t) => t.force_rls === true),
          policies: policies.length,
          roles,
          memberships,
          schemas,
          defaults,
          databaseACL,
          aclFingerprint,
          extensions,
          installedExtensions,
          counts,
          transportVerified: true,
          remoteWrites: false,
        },
        null,
        2,
      ),
    );
    await client.query("ROLLBACK");
    if (!exactBaseline) process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}
main().catch((error) => {
  const code = (error as { code?: unknown }).code;
  console.error(
    "STOP: read-only verification failed" +
      (typeof code === "string" && /^[A-Z0-9_]{1,24}$/.test(code)
        ? " [" + code + "]"
        : "") +
      ". Target/baseline unverified. Connection details suppressed; no write attempted.",
  );
  process.exitCode = 1;
});
