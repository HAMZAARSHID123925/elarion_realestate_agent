import { assertPrincipal, type Principal } from "./session-contract";
import { signContext, type ContextConfiguration } from "./identity-context";
import type { BoundClient } from "./transaction";
/** Fixed domain operation, not a caller-supplied SQL callback. Prepared, not wired to HTTP. */
export async function acceptInvitedMembership(input: {
  principal: Principal;
  companyId: string;
  token: string;
  context: ContextConfiguration;
  acquire: () => Promise<BoundClient>;
  verify: (c: BoundClient) => Promise<void>;
}) {
  assertPrincipal(input.principal);
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.token))
    throw new Error("Invitation unavailable");
  const c = await input.acquire();
  let destroy = true;
  try {
    await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='15s'");
    await input.verify(c);
    const rows = (
      await c.query(
        "SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS xid",
      )
    ).rows;
    if (
      rows.length !== 1 ||
      typeof rows[0]?.pid !== "number" ||
      typeof rows[0]?.xid !== "string"
    )
      throw new Error("Missing transaction evidence");
    const context = signContext(
      input.principal,
      { companyId: input.companyId, permission: "invitation.accept" },
      { pid: rows[0].pid, xid: rows[0].xid },
      input.context,
    );
    await c.query(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [context.payload, context.mac],
    );
    const result = (
      await c.query(
        "SELECT unitrally_security.accept_invitation($1::text) AS membership_id",
        [input.token],
      )
    ).rows;
    if (result.length !== 1 || typeof result[0]?.membership_id !== "string")
      throw new Error("Missing acceptance evidence");
    await c.query("COMMIT");
    destroy = false;
    return { membershipId: result[0].membership_id };
  } catch {
    try {
      await c.query("ROLLBACK");
    } catch {
      /* Destroy any failed or uncertain checkout. */
    }
    throw new Error(
      "Invitation acceptance failed; no automatic retry. Reconcile uncertain commits.",
    );
  } finally {
    c.release(destroy);
  }
}
