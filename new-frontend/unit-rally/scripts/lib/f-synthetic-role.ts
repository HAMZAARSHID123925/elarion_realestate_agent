import { z } from "zod";
import type { QueryClient } from "./phase1-migration-package";
import { roleProposals } from "../../src/server/auth/role-proposals";
import { assertDevelopmentDatabaseTarget } from "../../src/server/development/database-target";
import { SecurityExecutionError } from "./milestone-a-execution";
/** Explicit privileged FIXTURE setup, never ordinary role-management access.
 * Called only by the acceptance operator after separate synthetic-write approval.
 * One narrow six-key role, no memberships/grants, no login or schema changes. */
export async function createSyntheticManagerRole(
  c: QueryClient,
  companyId: string,
  roleId: string,
) {
  z.uuid().parse(companyId);
  z.uuid().parse(roleId);
  let started = false,
    committing = false;
  try {
    started = true;
    await c.query("BEGIN");
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='15s'");
    await assertDevelopmentDatabaseTarget(c);
    const op = (
      await c.query(
        "SELECT current_user AS operator,session_user AS session_operator",
      )
    ).rows;
    if (
      op.length !== 1 ||
      op[0]?.operator !== "neondb_owner" ||
      op[0]?.session_operator !== "neondb_owner"
    )
      throw new Error();
    await c.query(
      "LOCK TABLE public.roles,public.role_permissions,public.permissions,public.companies IN SHARE ROW EXCLUSIVE MODE",
    );
    const rows = (
      await c.query(
        "SELECT id FROM public.companies WHERE id=$1 AND name LIKE 'SYNTHETIC DEVELOPMENT%' AND archived_at IS NULL",
        [companyId],
      )
    ).rows;
    if (
      rows.length !== 1 ||
      (await c.query("SELECT id FROM public.roles WHERE id=$1", [roleId])).rows
        .length !== 0
    )
      throw new Error();
    await c.query(
      "INSERT INTO public.roles(id,company_id,name,is_system) VALUES($1,$2,'SYNTHETIC DEVELOPMENT scoped manager',false)",
      [roleId, companyId],
    );
    for (const key of roleProposals.propertyManager.permissions) {
      await c.query(
        "INSERT INTO public.permissions(key,catalog_version,description) VALUES($1,1,'Synthetic development acceptance catalog') ON CONFLICT(key) DO NOTHING",
        [key],
      );
      await c.query(
        "INSERT INTO public.role_permissions(company_id,role_id,permission_key) VALUES($1,$2,$3)",
        [companyId, roleId, key],
      );
    }
    await c.query(
      "INSERT INTO public.audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id,metadata) VALUES($1,'operator','70000000-0000-4000-8000-000000000001','synthetic.fixture.role','role',$2,jsonb_build_object('purpose','F_SYNTHETIC_ACCEPTANCE_ONLY'))",
      [companyId, roleId],
    );
    committing = true;
    await c.query("COMMIT");
    return { status: "COMMITTED", roleId };
  } catch {
    let rolled = false;
    if (started)
      try {
        await c.query("ROLLBACK");
        rolled = true;
      } catch {
        /* No retry. */
      }
    throw new SecurityExecutionError(
      committing || !rolled ? "UNKNOWN" : "ROLLED_BACK",
    );
  }
}
