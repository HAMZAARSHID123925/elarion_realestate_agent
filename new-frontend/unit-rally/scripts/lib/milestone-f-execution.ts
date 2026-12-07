import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { checkMilestoneF } from "../check-milestone-f";
import { prepareDevelopmentBootstrap } from "../../src/server/development/bootstrap-plan";
import {
  type QueryClient,
  target,
  loadPackage,
  tableNames,
} from "./phase1-migration-package";
import {
  activationIdentity,
  activationPostconditions,
  verifyActivation,
} from "./phase1-activation-execution";
import { roleProposals } from "../../src/server/auth/role-proposals";
import { SecurityExecutionError } from "./milestone-a-execution";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const fApproval = z
  .object({
    status: z.literal("APPROVED"),
    reference: z.string().trim().min(1).max(500),
    approvedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    packageSha256: digest,
    accessSqlSha256: digest,
    baselineSha256: digest,
    target: z
      .object({
        project: z.literal(target.project),
        branch: z.literal(target.branch),
        database: z.literal(target.database),
      })
      .strict(),
    scope: z.literal(
      "F2_V2_RESTRICTED_LOGIN_RETAIN_TEMP_PRIVATE_BOOTSTRAP_ONLY",
    ),
    retainedTempRiskAccepted: z.literal(true),
  })
  .strict();
export type FApproval = z.infer<typeof fApproval>;
type PrivateInput = Parameters<typeof prepareDevelopmentBootstrap>[0];
const services = [
  "unitrally_runtime",
  "unitrally_auth_runtime",
  "unitrally_mail_runtime",
];
const marker = "PHASE1_MILESTONE_F2_V2_DEVELOPMENT";
export const hashEvidence = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Entire application object definitions/ACLs plus provider and membership state.
// No passwords, key bytes, session tokens or business rows are selected.
export const stableEvidence = `SELECT jsonb_build_object(
 'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),nspacl::text) ORDER BY nspname) FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema'),
 'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity) ORDER BY n.nspname,c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','drizzle') OR n.nspname LIKE 'unitrally_%'),
 'policies',(SELECT jsonb_agg(jsonb_build_array(schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check) ORDER BY schemaname,tablename,policyname) FROM pg_policies WHERE schemaname='public' OR schemaname='drizzle' OR schemaname LIKE 'unitrally_%'),
 'functions',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid,p.proowner,p.proacl::text,pg_get_functiondef(p.oid)) ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname LIKE 'unitrally_%' AND p.prokind='f'),
 'constraints',(SELECT jsonb_agg(jsonb_build_array(conrelid,conname,pg_get_constraintdef(oid)) ORDER BY conrelid,conname) FROM pg_constraint WHERE connamespace IN(SELECT oid FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'unitrally_%')),
 'defaults',(SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY oid),'[]') FROM pg_default_acl d),
 'memberships',(SELECT jsonb_agg(to_jsonb(m) ORDER BY roleid,member,grantor) FROM pg_auth_members m),
 'settings',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY setdatabase,setrole),'[]') FROM pg_db_role_setting s),
 'providers',(SELECT jsonb_agg(to_jsonb(r) ORDER BY rolname) FROM pg_roles r WHERE rolname NOT LIKE 'unitrally_%'),
 'journal',(SELECT jsonb_agg(jsonb_build_array(id,hash,created_at) ORDER BY id) FROM drizzle.__drizzle_migrations),
 'acl',(SELECT coalesce(jsonb_agg(jsonb_build_array(a.grantor,a.grantee,a.privilege_type,a.is_grantable) ORDER BY a.grantor,a.grantee,a.privilege_type),'[]') FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a WHERE datname=current_database())
) AS evidence`;
async function one(c: QueryClient, sql: string, values?: unknown[]) {
  const rows = (await c.query(sql, values)).rows;
  if (rows.length !== 1) throw new Error("Missing or ambiguous evidence");
  return rows[0]!;
}
async function identity(c: QueryClient) {
  const r = await one(c, activationIdentity);
  if (
    Object.entries(target).some(([k, v]) => r[k] !== v) ||
    r.session_operator !== target.operator ||
    typeof r.version !== "number" ||
    r.version < 180000 ||
    r.version >= 190000
  )
    throw new Error("Target mismatch");
}
async function roleState(
  c: QueryClient,
  installed: boolean,
  expiresAt?: string,
) {
  const rows = (
    await c.query(
      `SELECT rolname,rolcanlogin,rolconnlimit,rolvaliduntil,rolsuper,rolbypassrls,rolinherit,rolcreaterole,rolcreatedb,rolreplication,has_database_privilege(oid,current_database(),'TEMP') temp,has_database_privilege(oid,current_database(),'CREATE') create_db FROM pg_roles WHERE rolname LIKE 'unitrally_%' ORDER BY rolname`,
    )
  ).rows;
  if (rows.length !== 8) throw new Error("Role inventory mismatch");
  for (const r of rows) {
    const service = services.indexOf(String(r.rolname));
    if (
      [
        "rolsuper",
        "rolbypassrls",
        "rolinherit",
        "rolcreaterole",
        "rolcreatedb",
        "rolreplication",
        "create_db",
      ].some((k) => r[k] !== false) ||
      r.rolcanlogin !== (installed && service >= 0)
    )
      throw new Error("Unsafe role");
    if (
      installed &&
      service >= 0 &&
      (r.temp !== true ||
        r.rolconnlimit !== [6, 6, 2][service] ||
        !expiresAt ||
        new Date(r.rolvaliduntil as string).getTime() !== Date.parse(expiresAt))
    )
      throw new Error("Role lease mismatch");
  }
}
async function installation(c: QueryClient, installed: boolean) {
  // The old verifier stays frozen. Adapt ONLY its two expected F-state deltas,
  // after independently enforcing exact service attributes and F marker below.
  await verifyActivation({
    query: async (s, v) => {
      const result = await c.query(s, v);
      if (installed && s === activationPostconditions)
        return {
          rows: result.rows.map((r) => ({
            ...r,
            restricted_roles: 8,
            history: (r.history as unknown[][]).filter((h) => h[0] !== marker),
          })),
        };
      return result;
    },
  });
  const journal = await c.query(
    "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
  );
  if (
    JSON.stringify(journal.rows.map((r) => r.hash)) !==
    JSON.stringify(loadPackage().migrations.map((m) => m.sha256))
  )
    throw new Error("Migration history drift");
}
/** Structural acceptance check AFTER business fixtures exist; does not claim
 * bootstrap emptiness or business-level acceptance. Still enforces every role,
 * helper, RLS, data-grant and original journal boundary independently. */
export async function verifyFServiceState(c: QueryClient, expiresAt: string) {
  await identity(c);
  await roleState(c, true, expiresAt);
  await installation(c, true);
}
export async function inspectF(c: QueryClient, approval?: FApproval) {
  const pkg = checkMilestoneF();
  await identity(c);
  const history = (
    await c.query(
      "SELECT package_id,content_sha256 FROM drizzle.security_activation_batches ORDER BY package_id",
    )
  ).rows;
  const f = history.filter((r) => r.package_id === marker);
  const installed = f.length === 1;
  if (
    f.length > 1 ||
    history.length !== (installed ? 6 : 5) ||
    (installed && f[0]!.content_sha256 !== pkg.packageSha256)
  )
    throw new Error("PARTIAL_OR_DIFFERENT_INSTALLATION");
  await roleState(c, installed, approval?.expiresAt);
  await installation(c, installed);
  const evidence = (await one(c, stableEvidence)).evidence;
  if (!evidence || typeof evidence !== "object")
    throw new Error("No baseline evidence");
  const baselineSha256 = hashEvidence(evidence);
  if (approval && approval.baselineSha256 !== baselineSha256)
    throw new Error("Security baseline drift");
  const counts = await one(
    c,
    `SELECT (SELECT count(*)::int FROM unitrally_security.context_keys) keys,(SELECT count(*)::int FROM unitrally_auth."user") users,(SELECT count(*)::int FROM unitrally_auth.account) accounts,(SELECT count(*)::int FROM unitrally_onboarding.recipes) recipes,(SELECT count(*)::int FROM unitrally_onboarding.operators) operators`,
  );
  if (!installed) {
    if (
      Object.keys(counts).length !== 5 ||
      Object.values(counts).some((v) => v !== 0)
    )
      throw new Error("Unexpected bootstrap state");
    for (const name of tableNames) {
      const r = await one(
        c,
        `SELECT count(*)::int AS n FROM ${name
          .split(".")
          .map((p) => '"' + p + '"')
          .join(".")}`,
      );
      if (r.n !== 0) throw new Error("Existing application data");
    }
  } else {
    if (!approval)
      throw new Error("Approved lease needed to reconcile F state");
    if (
      Object.keys(counts).length !== 5 ||
      Object.values(counts).some((v) => v !== 1)
    )
      throw new Error(
        "Unexpected bootstrap records; acceptance state needs separate reconciliation",
      );
    const r = await one(
      c,
      `SELECT EXISTS(SELECT 1 FROM unitrally_security.context_keys WHERE key_id='development-f-v1' AND max_lifetime_seconds=30 AND valid_to=$1::timestamptz AND valid_from<=clock_timestamp()) key_ok,EXISTS(SELECT 1 FROM unitrally_auth."user" WHERE id='70000000-0000-4000-8000-000000000001' AND email='development.operator@example.invalid' AND email_verified) user_ok,EXISTS(SELECT 1 FROM unitrally_onboarding.operators WHERE subject='70000000-0000-4000-8000-000000000001' AND NOT can_recover AND approval_ref='MILESTONE_F_SYNTHETIC_ONLY' AND recipe_id='70000000-0000-4000-8000-000000000003' AND valid_until<=$1::timestamptz) operator_ok,EXISTS(SELECT 1 FROM unitrally_auth.account WHERE id='70000000-0000-4000-8000-000000000002' AND user_id='70000000-0000-4000-8000-000000000001' AND account_id=user_id AND provider_id='credential' AND password IS NOT NULL) account_ok,EXISTS(SELECT 1 FROM unitrally_onboarding.recipes WHERE id='70000000-0000-4000-8000-000000000003' AND approval_ref='MILESTONE_F_SYNTHETIC_ONLY' AND permissions=$2::text[] AND valid_until<=$1::timestamptz) recipe_ok`,
      [
        approval.expiresAt,
        [
          ...roleProposals.companyAdministrator.permissions,
          ...roleProposals.buildingSetupOperator.permissions,
        ],
      ],
    );
    if (Object.keys(r).length !== 5 || Object.values(r).some((v) => v !== true))
      throw new Error("Bootstrap postcondition mismatch");
  }
  return {
    status: installed
      ? "MATCHING_F_INSTALLATION"
      : "MATCHING_NOLOGIN_INSTALLATION",
    baselineSha256,
    packageSha256: pkg.packageSha256,
    counts,
  };
}
export async function reconcileF(c: QueryClient, approval?: FApproval) {
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    return await inspectF(c, approval);
  } finally {
    await c.query("ROLLBACK");
  }
}
export async function executeF(
  c: QueryClient,
  rawApproval: unknown,
  input: PrivateInput,
) {
  let started = false,
    committing = false;
  try {
    const a = fApproval.parse(rawApproval),
      pkg = checkMilestoneF(),
      now = Date.now();
    if (
      a.packageSha256 !== pkg.packageSha256 ||
      a.accessSqlSha256 !== pkg.accessSqlSha256 ||
      Date.parse(a.approvedAt) > now ||
      Date.parse(a.approvedAt) < now - 86400000 ||
      Date.parse(a.expiresAt) !== input.expiresAt.getTime() ||
      Date.parse(a.expiresAt) <= now + 300000 ||
      Date.parse(a.expiresAt) > now + 3600000
    )
      throw new Error();
    const statements = prepareDevelopmentBootstrap(input);
    const baseline = await reconcileF(c, a);
    if (baseline.status !== "MATCHING_NOLOGIN_INSTALLATION") throw new Error();
    started = true;
    await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='30s'");
    const lock = await one(
      c,
      "SELECT pg_try_advisory_xact_lock(184721,6) AS locked",
    );
    if (lock.locked !== true) throw new Error();
    await c.query(
      "LOCK TABLE " +
        [
          ...tableNames,
          "unitrally_security.context_keys",
          "unitrally_onboarding.recipes",
          "unitrally_onboarding.operators",
          "drizzle.security_activation_batches",
        ]
          .map((n) =>
            n
              .split(".")
              .map((p) => '"' + p + '"')
              .join("."),
          )
          .join(",") +
        " IN ACCESS EXCLUSIVE MODE",
    );
    await inspectF(c, a);
    await c.query(
      "SELECT set_config('unitrally.milestone_f_approval','F2_V2_RETAIN_TEMP_EXACT_APPROVAL',true),set_config('unitrally.development_until',$1,true),set_config('unitrally.milestone_f_package_sha256',$2,true)",
      [a.expiresAt, pkg.packageSha256],
    );
    // Preserve every candidate guard and postcheck; remove only its outer boundary.
    const sql = readFileSync(
      new URL(
        "../../docs/02-management/security/milestone-f2-v2-development-access-candidate.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const begin = sql.indexOf("BEGIN;"),
      end = sql.lastIndexOf("COMMIT;");
    if (
      begin < 0 ||
      end <= begin ||
      sql
        .slice(end + 7)
        .split("\n")
        .some((l) => l.trim() && !l.trim().startsWith("--"))
    )
      throw new Error();
    // Candidate must run before bootstrap: its NOLOGIN and empty-history guard is retained.
    await c.query(sql.slice(begin + 6, end));
    for (const s of statements) await c.query(s.sql, s.values);
    await inspectF(c, a);
    committing = true;
    await c.query("COMMIT");
    return { status: "COMMITTED", packageSha256: pkg.packageSha256 };
  } catch {
    let rolled = false;
    if (started)
      try {
        await c.query("ROLLBACK");
        rolled = true;
      } catch {
        /* Reconcile using NEW connection. */
      }
    throw new SecurityExecutionError(
      committing || (started && !rolled)
        ? "UNKNOWN"
        : started
          ? "ROLLED_BACK"
          : "NOT_STARTED",
    );
  }
}
