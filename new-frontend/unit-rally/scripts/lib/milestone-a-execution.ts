/** Reviewed execution CORE for an explicitly approved future operator integration.
 * No pg import, URL, environment loader or remote entry point. Offline tests inject
 * fixtures. The package CLI cannot invoke this function. */
import { compileMilestoneA } from "../milestone-a-package";
import type { QueryClient } from "./phase1-migration-package";
export class SecurityExecutionError extends Error {
  constructor(readonly outcome: "NOT_STARTED" | "ROLLED_BACK" | "UNKNOWN") {
    super(
      "Security execution stopped: " +
        outcome +
        ". Reconcile independently; no automatic retry.",
    );
  }
}
const metadata = `SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,
current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch,
current_setting('server_version_num')::integer AS version`;
const providerSnapshot = `SELECT jsonb_build_object('defaults',(
SELECT coalesce(jsonb_agg(jsonb_build_array(r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype::text,d.defaclacl::text) ORDER BY r.rolname,coalesce(n.nspname,'global'),d.defaclobjtype),'[]'::jsonb)
FROM pg_default_acl d JOIN pg_roles r ON r.oid=d.defaclrole LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace),
'providers',(SELECT jsonb_agg(jsonb_build_array(rolname,rolsuper,rolbypassrls,rolinherit,rolcanlogin,
has_database_privilege(oid,current_database(),'CREATE'),has_database_privilege(oid,current_database(),'TEMP'),has_database_privilege(oid,current_database(),'CONNECT')) ORDER BY rolname)
FROM pg_roles WHERE rolname IN ('cloud_admin','neon_service','neondb_owner','neon_superuser'))) AS snapshot`;
export const milestoneAPostconditions = `SELECT
(SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND
 (n.nspname IN ('public','unitrally_auth','unitrally_security','unitrally_onboarding') OR (n.nspname='drizzle' AND c.relname='security_activation_batches')) AND c.relrowsecurity AND c.relforcerowsecurity) AS forced_tables,
(SELECT count(*)::int FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_policy_owner','unitrally_access_owner','unitrally_onboarding_owner')
AND NOT(rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication)) AS restricted_roles,
(SELECT count(*)::int FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth','unitrally_security','unitrally_onboarding') AND 0=ANY(p.polroles)) AS public_policies,
(SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_security') AS security_functions,
(SELECT content_sha256 FROM drizzle.security_activation_batches WHERE package_id='PHASE1_MILESTONE_A') AS bundle_hash`;
/** Approval is an operator's trace record, NOT a credential or substitute for the
 * founder's separate human authorization. Never called by the web application. */
export async function executeMilestoneA(
  client: QueryClient,
  approval: { bundleHash: string; reference: string; approvedAt: string },
) {
  const { plan, sql } = compileMilestoneA();
  if (
    approval.bundleHash !== plan.bundleHash ||
    !approval.reference.trim() ||
    !Number.isFinite(Date.parse(approval.approvedAt))
  )
    throw new SecurityExecutionError("NOT_STARTED");
  let started = false,
    commitAttempted = false;
  try {
    const rows = (await client.query(metadata)).rows;
    const row = rows.length === 1 ? rows[0] : undefined;
    if (
      !row ||
      row.database !== plan.target.database ||
      row.operator !== plan.target.operator ||
      row.session_operator !== plan.target.operator ||
      row.project !== plan.target.project ||
      row.branch !== plan.target.branch ||
      typeof row.version !== "number" ||
      row.version < 180000 ||
      row.version >= 190000
    )
      throw new Error("Target mismatch");
    const before = (await client.query(providerSnapshot)).rows;
    if (before.length !== 1 || !before[0]?.snapshot)
      throw new Error("Missing provider evidence");
    started = true;
    await client.query(sql); // One BEGIN, no COMMIT. Every candidate's guards retained.
    const post = (await client.query(milestoneAPostconditions)).rows;
    const p = post.length === 1 ? post[0] : undefined;
    if (
      !p ||
      p.forced_tables !== 29 ||
      p.restricted_roles !== 5 ||
      p.public_policies !== 0 ||
      p.security_functions !== 16 ||
      p.bundle_hash !== plan.bundleHash
    )
      throw new Error("Postcondition mismatch");
    const after = (await client.query(providerSnapshot)).rows;
    if (
      after.length !== 1 ||
      JSON.stringify(after[0]?.snapshot) !== JSON.stringify(before[0]?.snapshot)
    )
      throw new Error("Provider baseline changed");
    commitAttempted = true;
    await client.query("COMMIT");
    return { status: "COMMITTED" as const, bundleHash: plan.bundleHash };
  } catch {
    if (!started) throw new SecurityExecutionError("NOT_STARTED");
    let rolledBack = false;
    try {
      await client.query("ROLLBACK");
      rolledBack = true;
    } catch {
      /* Unknown connection/commit state. */
    }
    throw new SecurityExecutionError(
      commitAttempted || !rolledBack ? "UNKNOWN" : "ROLLED_BACK",
    );
  }
}
