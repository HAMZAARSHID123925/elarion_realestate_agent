import { signContext } from "../auth/identity-context";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import type { SecurityConnection } from "../auth/company-operations";
import {
  operationPermission,
  pageSchema,
  recordSchema,
  type BuildingRepository,
  type BuildingMutation,
  type BuildingQuery,
} from "../../lib/buildings/contracts";

export class BuildingOperationError extends Error {
  constructor(
    public readonly code: "conflict" | "denied" | "uncertain",
    message: string,
  ) {
    super(message);
  }
}
/** Inject only createDatabaseInfrastructure().securityConnection(). No owner URL,
 * raw Drizzle pool, browser identity or automatic retry can enter this adapter. */
export function createPostgresBuildingRepository(
  connection: SecurityConnection,
  principal: Principal,
): BuildingRepository {
  async function run(
    input: BuildingQuery | BuildingMutation,
    mutation: boolean,
  ) {
    assertPrincipal(principal);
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
          "SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS xid",
        )
      ).rows;
      if (
        binding.length !== 1 ||
        typeof binding[0]?.pid !== "number" ||
        typeof binding[0]?.xid !== "string"
      )
        throw new Error("Missing binding");
      const signed = signContext(
        principal,
        {
          companyId: input.companyId,
          permission: operationPermission(
            input.kind,
            "operation" in input ? input.operation : "read",
          ),
        },
        { pid: binding[0].pid, xid: binding[0].xid },
        connection.context,
      );
      await client.query(
        "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
        [signed.payload, signed.mac],
      );
      const rows = (
        await client.query(
          mutation
            ? "SELECT unitrally_buildings.mutate($1::jsonb)::text AS result"
            : "SELECT unitrally_buildings.list($1::jsonb)::text AS result",
          [JSON.stringify(input)],
        )
      ).rows;
      if (rows.length !== 1 || typeof rows[0]?.result !== "string")
        throw new Error("Missing operation evidence");
      const value: unknown = JSON.parse(rows[0].result);
      const evidence = mutation
        ? recordSchema.parse(value)
        : pageSchema.parse(value);
      // Validate scope before COMMIT as well as at the service boundary. A
      // malformed RPC result must not become a successfully committed mutation.
      if ("operation" in input) {
        const record = recordSchema.parse(evidence);
        if (
          record.companyId !== input.companyId ||
          record.propertyId !== input.propertyId ||
          record.id !== input.id ||
          record.kind !== input.kind ||
          record.version !== input.expectedVersion + 1
        )
          throw new Error("Invalid scoped mutation evidence");
      } else {
        const page = pageSchema.parse(evidence);
        if (
          page.page !== input.page ||
          page.pageSize !== input.pageSize ||
          page.items.some(
            (r) =>
              r.companyId !== input.companyId ||
              r.kind !== input.kind ||
              (input.propertyId !== null &&
                r.propertyId !== input.propertyId) ||
              (input.id !== null && r.id !== input.id),
          )
        )
          throw new Error("Invalid scoped list evidence");
      }
      committing = true;
      await client.query("COMMIT");
      destroy = false;
      return evidence;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* Discard checkout. */
      }
      if (
        !committing &&
        typeof error === "object" &&
        error !== null &&
        "code" in error
      ) {
        if (
          ["23505", "23P01", "40001", "55P03", "P0002"].includes(
            String(error.code),
          )
        )
          throw new BuildingOperationError(
            "conflict",
            "This record changed, conflicts with an active identifier, or is busy. Reload before retrying.",
          );
        if (String(error.code) === "42501")
          throw new BuildingOperationError(
            "denied",
            "Record unavailable or access revoked.",
          );
      }
      throw new BuildingOperationError(
        "uncertain",
        "Unable to confirm the operation. Reconcile the record before retrying.",
      );
    } finally {
      client.release(destroy);
    }
  }
  return {
    list: async (q) => pageSchema.parse(await run(q, false)),
    mutate: async (c) => recordSchema.parse(await run(c, true)),
  };
}
