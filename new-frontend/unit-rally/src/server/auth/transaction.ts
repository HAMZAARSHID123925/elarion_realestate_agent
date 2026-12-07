import { signContext, type ContextConfiguration } from "./identity-context";
import { assertPrincipal, type Principal } from "./session-contract";
import type { PermissionKey } from "./permission-contract";
export interface BoundClient {
  query(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
  release(destroy?: boolean): void;
}
/** Injection point for a VERIFIED restricted checkout, not an HTTP SQL gateway.
 * No production caller/credential activation exists yet. Queries must use this handle. */
export async function authenticatedTransaction<T>(
  input: {
    acquire: () => Promise<BoundClient>;
    verify: (c: BoundClient) => Promise<void>;
    principal: Principal;
    companyId: string;
    propertyId?: string;
    permission: PermissionKey;
    context: ContextConfiguration;
  },
  work: (client: BoundClient) => Promise<T>,
): Promise<T> {
  assertPrincipal(input.principal);
  const c = await input.acquire();
  let failed = true;
  try {
    await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await c.query("SET LOCAL search_path = pg_catalog, pg_temp");
    await input.verify(c); // Every checkout, including pooled reuse; no fallback.
    const rows = (
      await c.query(
        "SELECT pg_backend_pid() AS pid, pg_current_xact_id()::text AS xid",
      )
    ).rows;
    if (
      rows.length !== 1 ||
      typeof rows[0]?.pid !== "number" ||
      typeof rows[0]?.xid !== "string"
    )
      throw new Error("Missing transaction evidence");
    const envelope = signContext(
      input.principal,
      { companyId: input.companyId, permission: input.permission },
      { pid: rows[0].pid, xid: rows[0].xid },
      input.context,
    );
    await c.query(
      "SELECT set_config('unitrally.context',$1,true), set_config('unitrally.mac',$2,true)",
      [envelope.payload, envelope.mac],
    );
    // Database must authenticate context AND current membership; raw SET is insufficient.
    const evidence = (
      await c.query(
        "SELECT unitrally_security.authorize($1::uuid,$2::uuid,$3::text) AS allowed",
        [input.companyId, input.propertyId ?? null, input.permission],
      )
    ).rows;
    if (evidence.length !== 1 || evidence[0]?.allowed !== true)
      throw new Error("Access denied");
    const value = await work(c);
    await c.query("COMMIT");
    failed = false;
    return value;
  } catch {
    try {
      await c.query("ROLLBACK");
    } catch {
      /* Always destroy failed/uncertain connections. */
    }
    throw new Error(
      "Authenticated transaction failed; no automatic retry. Reconcile uncertain commits.",
    );
  } finally {
    c.release(failed);
  }
}
