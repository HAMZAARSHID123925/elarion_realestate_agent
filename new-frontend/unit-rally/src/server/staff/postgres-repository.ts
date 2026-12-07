import type { SecurityConnection } from "../auth/company-operations";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import { signContext } from "../auth/identity-context";
import { invitationCapability } from "../auth/invitations";
import { receiptTarget } from "./service";
import type { BoundClient } from "../auth/transaction";
import {
  staffPermission,
  staffPage,
  staffReceipt,
  dashboardData,
  type StaffQuery,
  type StaffCommand,
  type DashboardQuery,
} from "../../lib/staff/contracts";
import type { PermissionKey } from "../auth/permission-contract";
/** Must stage an encrypted, durable outbox record ON THIS TRANSACTION. Sending
 * email or using an external queue here is forbidden. No live implementation. */
export interface InvitationOutbox {
  stage(
    client: BoundClient,
    event: { requestId: string; capability: string },
  ): Promise<void>;
}
export class StaffError extends Error {
  constructor(
    public readonly code: "unavailable" | "denied" | "conflict" | "uncertain",
    message: string,
  ) {
    super(message);
  }
}
export function createStaffPostgresRepository(
  connection: SecurityConnection,
  principal: Principal,
  outbox: InvitationOutbox | null = null,
) {
  async function run(
    input: StaffQuery | StaffCommand | DashboardQuery,
    kind: "list" | "mutate" | "dashboard",
  ) {
    assertPrincipal(principal);
    const command = "operation" in input ? input : null;
    const invitation =
      command && ["invite", "resend"].includes(command.operation)
        ? invitationCapability()
        : null;
    if (invitation && !outbox)
      throw new StaffError(
        "unavailable",
        "Invitation delivery is not activated. No invitation was created.",
      );
    const permission: PermissionKey = command
      ? staffPermission(command)
      : "view" in input
        ? `dashboard.${input.view}.read`
        : (input as StaffQuery).mode === "company"
          ? "company.members.read"
          : "property.access.delegate";
    const client = await connection.acquire();
    let destroy = true,
      committing = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await client.query("SET LOCAL search_path=pg_catalog,pg_temp");
      await client.query("SET LOCAL lock_timeout='5s'");
      await client.query("SET LOCAL statement_timeout='15s'");
      await connection.verify(client);
      const binding = (
        await client.query(
          "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
        )
      ).rows;
      if (
        binding.length !== 1 ||
        typeof binding[0]?.pid !== "number" ||
        typeof binding[0]?.xid !== "string"
      )
        throw new Error("Missing transaction evidence");
      const envelope = signContext(
        principal,
        { companyId: input.companyId, permission },
        { pid: binding[0].pid, xid: binding[0].xid },
        connection.context,
      );
      await client.query(
        "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
        [envelope.payload, envelope.mac],
      );
      const sql = {
        list: "SELECT unitrally_staff.snapshot($1::jsonb)::text result",
        mutate: "SELECT unitrally_staff.mutate($1::jsonb)::text result",
        dashboard: "SELECT unitrally_staff.overview($1::jsonb)::text result",
      }[kind];
      const rows = (
        await client.query(sql, [
          JSON.stringify({
            ...input,
            ...(invitation ? { capabilityDigest: invitation.digest } : {}),
          }),
        ])
      ).rows;
      if (rows.length !== 1 || typeof rows[0]?.result !== "string")
        throw new Error("Missing RPC evidence");
      const value: unknown = JSON.parse(rows[0].result);
      if (kind === "list") {
        const r = staffPage.parse(value),
          q = input as StaffQuery;
        if (
          r.companyId !== q.companyId ||
          r.mode !== q.mode ||
          r.propertyId !== q.propertyId ||
          r.page !== q.page ||
          r.pageSize !== q.pageSize ||
          (q.mode === "property" &&
            r.members.some(
              (m) =>
                m.id !== q.targetId ||
                m.grants.some((g) => g.propertyId !== q.propertyId),
            ))
        )
          throw new Error("Invalid staff scope");
      }
      if (kind === "mutate") {
        const r = staffReceipt.parse(value);
        if (
          r.companyId !== input.companyId ||
          r.requestId !== command?.requestId ||
          r.operation !== command.operation ||
          r.id !== receiptTarget(command)
        )
          throw new Error("Invalid receipt");
      }
      if (kind === "dashboard") {
        const r = dashboardData.parse(value),
          q = input as DashboardQuery;
        if (
          r.companyId !== q.companyId ||
          r.view !== q.view ||
          r.propertyId !== q.propertyId ||
          (q.propertyId !== null &&
            r.properties.some((p) => p.id !== q.propertyId)) ||
          r.activeBuildings !== r.properties.length ||
          (r.activeUnits !== null &&
            r.activeUnits !==
              r.properties.reduce((n, p) => n + (p.units ?? 0), 0))
        )
          throw new Error("Invalid dashboard scope");
      }
      if (invitation && command)
        await outbox!.stage(client, {
          requestId: command.requestId,
          capability: invitation.token,
        });
      committing = true;
      await client.query("COMMIT");
      destroy = false;
      return value;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* Destroy checkout. */
      }
      if (
        !committing &&
        typeof error === "object" &&
        error !== null &&
        "code" in error
      ) {
        if (["23505", "23P01", "P0002", "55P03"].includes(String(error.code)))
          throw new StaffError(
            "conflict",
            "Access changed or an overlapping assignment exists. Reload before retrying.",
          );
        if (error.code === "42501")
          throw new StaffError(
            "denied",
            "Operation unavailable or access revoked.",
          );
      }
      throw new StaffError(
        "uncertain",
        "Operation could not be confirmed. Reconcile before retrying.",
      );
    } finally {
      client.release(destroy);
    }
  }
  return {
    list: async (q: StaffQuery) => staffPage.parse(await run(q, "list")),
    mutate: async (c: StaffCommand) =>
      staffReceipt.parse(await run(c, "mutate")),
    overview: async (q: DashboardQuery) =>
      dashboardData.parse(await run(q, "dashboard")),
  };
}
