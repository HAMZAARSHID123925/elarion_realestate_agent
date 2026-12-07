import { createDecipheriv, timingSafeEqual } from "node:crypto";
import { uuid } from "../../lib/staff/contracts";
import { invitationDigest } from "../auth/invitations";
import { canonicalEmail } from "../auth/security-defaults";
import type { SecurityEmail } from "../auth/auth-factory";

export interface EncryptedInvitation {
  companyId: string;
  requestId: string;
  keyId: string;
  nonce: Buffer;
  ciphertext: Buffer;
  tag: Buffer;
}
/** Trusted worker dependencies, NOT data accepted from a route. The adapter must
 * lease committed work and freshly verify the stored intent, current inviter and
 * exact role/delegation ceilings. No live worker role/queue/provider is activated. */
export interface InvitationDeliveryDependencies {
  origin: string;
  key(keyId: string): Promise<Buffer | null>;
  currentIntent(
    companyId: string,
    requestId: string,
  ): Promise<{
    companyId: string;
    requestId: string;
    allowed: boolean;
    recipient: string;
    capabilityDigest: string;
    expiresAt: Date;
  } | null>;
  send(message: SecurityEmail, idempotencyKey: string): Promise<void>;
}

/** One prepared attempt, no automatic retry. Sending cannot be atomic with SQL:
 * acknowledge only after transport evidence, reconcile ambiguous delivery, and
 * recheck permission at acceptance even after a message has left the server. */
export async function deliverEncryptedInvitation(
  record: EncryptedInvitation,
  dependencies: InvitationDeliveryDependencies,
): Promise<{ status: "SENT" | "SUPPRESSED"; requestId: string }> {
  let sending = false;
  try {
    const companyId = uuid.parse(record.companyId),
      requestId = uuid.parse(record.requestId);
    const origin = new URL(dependencies.origin);
    if (
      origin.protocol !== "https:" ||
      origin.origin !== dependencies.origin ||
      !/^[A-Za-z0-9_-]{1,32}$/.test(record.keyId) ||
      !Buffer.isBuffer(record.nonce) ||
      record.nonce.length !== 12 ||
      !Buffer.isBuffer(record.tag) ||
      record.tag.length !== 16 ||
      !Buffer.isBuffer(record.ciphertext) ||
      record.ciphertext.length < 1 ||
      record.ciphertext.length > 4096
    )
      throw new Error();
    const loaded = await dependencies.key(record.keyId);
    if (!Buffer.isBuffer(loaded) || loaded.length !== 32) throw new Error();
    const key = Buffer.from(loaded);
    let payload: unknown;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, record.nonce);
      decipher.setAAD(
        Buffer.from(
          JSON.stringify([
            "unitrally-invitation-outbox-v1",
            companyId,
            requestId,
            record.keyId,
          ]),
        ),
      );
      decipher.setAuthTag(record.tag);
      const bytes = Buffer.concat([
        decipher.update(record.ciphertext),
        decipher.final(),
      ]);
      try {
        payload = JSON.parse(bytes.toString("utf8"));
      } finally {
        bytes.fill(0);
      }
    } finally {
      key.fill(0);
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      Object.keys(payload).length !== 2 ||
      !("version" in payload) ||
      payload.version !== 1 ||
      !("capability" in payload) ||
      typeof payload.capability !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(payload.capability)
    )
      throw new Error();
    const intent = await dependencies.currentIntent(companyId, requestId);
    if (!intent || intent.allowed !== true)
      return { status: "SUPPRESSED", requestId };
    if (
      intent.companyId !== companyId ||
      intent.requestId !== requestId ||
      !(intent.expiresAt instanceof Date) ||
      !Number.isFinite(intent.expiresAt.getTime()) ||
      intent.expiresAt.getTime() <= Date.now() ||
      !/^[a-f0-9]{64}$/.test(intent.capabilityDigest) ||
      !timingSafeEqual(
        Buffer.from(intent.capabilityDigest, "hex"),
        Buffer.from(invitationDigest(payload.capability), "hex"),
      )
    )
      throw new Error();
    const recipient = canonicalEmail(intent.recipient);
    if (!recipient || !/^[^\s@]+@[^\s@]+$/.test(recipient)) throw new Error();
    const url = new URL("/activate", origin);
    url.hash = new URLSearchParams({
      capability: payload.capability,
      companyId,
      kind: "invitation",
    }).toString();
    sending = true;
    await dependencies.send(
      { kind: "invitation", recipient, url: url.toString() },
      `unitrally-invitation:${companyId}:${requestId}`,
    );
    return { status: "SENT", requestId };
  } catch {
    throw new Error(
      sending
        ? "Invitation delivery outcome unknown. Reconcile provider evidence before retrying."
        : "Invitation delivery unavailable. No message sent.",
    );
  }
}
