import { createCipheriv, randomBytes } from "node:crypto";
import { uuid } from "../../lib/staff/contracts";
import type { InvitationOutbox } from "./postgres-repository";
/** Injectable server key, never an env/owner-credential fallback. No delivery or
 * key provisioning occurs here. A future worker must revalidate the stored intent. */
export function createEncryptedInvitationOutbox(config: {
  companyId: string;
  keyId: string;
  key: Buffer;
}): InvitationOutbox {
  const companyId = uuid.parse(config.companyId);
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(config.keyId) || config.key.length !== 32)
    throw new Error("Invalid invitation outbox key configuration");
  const key = Buffer.from(config.key);
  return {
    async stage(client, event) {
      const requestId = uuid.parse(event.requestId);
      if (!/^[A-Za-z0-9_-]{43}$/.test(event.capability))
        throw new Error("Invalid prepared invitation");
      const nonce = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(
        Buffer.from(
          JSON.stringify([
            "unitrally-invitation-outbox-v1",
            companyId,
            requestId,
            config.keyId,
          ]),
        ),
      );
      const ciphertext = Buffer.concat([
        cipher.update(
          JSON.stringify({ version: 1, capability: event.capability }),
          "utf8",
        ),
        cipher.final(),
      ]);
      const result = await client.query(
        "SELECT unitrally_staff.stage_delivery($1::uuid,$2::uuid,$3::text,$4::bytea,$5::bytea,$6::bytea) AS staged",
        [
          companyId,
          requestId,
          config.keyId,
          nonce,
          ciphertext,
          cipher.getAuthTag(),
        ],
      );
      if (result.rows.length !== 1 || result.rows[0]?.staged !== true)
        throw new Error("Missing durable invitation staging evidence");
    },
  };
}
