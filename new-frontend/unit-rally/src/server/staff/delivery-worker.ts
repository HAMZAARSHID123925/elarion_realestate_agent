import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  deliverEncryptedInvitation,
  type InvitationDeliveryDependencies,
} from "./invitation-delivery";
import type { BoundClient } from "../auth/transaction";
import { deniedCapabilities } from "../../lib/db/security";

const uuid = z.string().uuid();
const envelope = z
  .object({
    companyId: uuid,
    requestId: uuid,
    keyId: z.string(),
    nonce: z.string().regex(/^[a-f0-9]{24}$/),
    ciphertext: z.string().regex(/^(?:[a-f0-9]{2}){1,4096}$/),
    tag: z.string().regex(/^[a-f0-9]{32}$/),
  })
  .strict();
export function assertDeliveryRole(rows: unknown) {
  const state = Array.isArray(rows) && rows.length === 1 ? rows[0] : undefined;
  if (
    !state ||
    Object.keys(state).length !== deniedCapabilities.length + 2 ||
    state.current_role !== "unitrally_mail_runtime" ||
    state.session_role !== "unitrally_mail_runtime" ||
    deniedCapabilities.some((key) => state[key] !== false)
  )
    throw new Error("Restricted delivery role evidence denied");
}
/** Restricted RPC transport. verify MUST check TLS, effective role and raw-data
 * denial on every checkout. No owner/Auth/runtime URL may substitute for mail. */
export function createInvitationWorker(input: {
  acquire(): Promise<BoundClient>;
  verify(client: BoundClient): Promise<void>;
  delivery: Omit<InvitationDeliveryDependencies, "currentIntent">;
}) {
  async function rpc(
    operation: "claim" | "intent" | "finish",
    values: unknown[],
  ) {
    const c = await input.acquire();
    let destroy = true;
    try {
      await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
      await c.query("SET LOCAL statement_timeout='15s'");
      await input.verify(c);
      const sql = {
        claim:
          "SELECT unitrally_staff.claim_delivery($1::uuid)::text AS result",
        intent:
          "SELECT unitrally_staff.delivery_intent($1::uuid,$2::uuid)::text AS result",
        finish:
          "SELECT unitrally_staff.finish_delivery($1::uuid,$2::uuid,$3::text) AS result",
      }[operation];
      const rows = (await c.query(sql, values)).rows;
      if (rows.length !== 1 || !Object.hasOwn(rows[0]!, "result"))
        throw new Error();
      const result = rows[0]!.result;
      if (operation === "finish" && result !== true) throw new Error();
      if (
        operation !== "finish" &&
        result !== null &&
        typeof result !== "string"
      )
        throw new Error();
      await c.query("COMMIT");
      destroy = false;
      return result;
    } catch {
      try {
        await c.query("ROLLBACK");
      } catch {
        /* destroy */
      }
      throw new Error(
        "Delivery transaction unconfirmed; reconcile without automatic retry",
      );
    } finally {
      c.release(destroy);
    }
  }
  return {
    async runOne() {
      const lease = randomUUID(),
        claimed = await rpc("claim", [lease]);
      if (claimed === null) return { status: "IDLE" as const };
      const row = envelope.parse(JSON.parse(claimed as string));
      const record = {
        ...row,
        nonce: Buffer.from(row.nonce, "hex"),
        ciphertext: Buffer.from(row.ciphertext, "hex"),
        tag: Buffer.from(row.tag, "hex"),
      };
      try {
        const receipt = await deliverEncryptedInvitation(record, {
          ...input.delivery,
          currentIntent: async (c, r) => {
            if (c !== row.companyId || r !== row.requestId) throw new Error();
            const raw = await rpc("intent", [row.requestId, lease]);
            if (raw === null) return null;
            const intent = z
              .object({
                companyId: uuid,
                requestId: uuid,
                allowed: z.literal(true),
                recipient: z.string(),
                capabilityDigest: z.string(),
                expiresAt: z.string().datetime({ offset: true }),
              })
              .strict()
              .parse(JSON.parse(raw as string));
            return { ...intent, expiresAt: new Date(intent.expiresAt) };
          },
        });
        await rpc("finish", [
          row.requestId,
          lease,
          receipt.status === "SENT" ? "submitted" : "suppressed",
        ]);
        return { status: receipt.status, requestId: row.requestId };
      } catch {
        // Leased work never automatically requeues, even if delivery never started.
        // A failed finish may have committed: do not overwrite/retry uncertain state.
        throw new Error(
          "Delivery attempt unresolved. Reconcile lease and provider evidence before retrying.",
        );
      }
    },
  };
}
