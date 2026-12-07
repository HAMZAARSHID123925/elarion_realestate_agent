import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { assertPrincipal, type Principal } from "./session-contract";
export function invitationCapability() {
  const token = randomBytes(32).toString("base64url");
  return { token, digest: invitationDigest(token) };
}
export function invitationDigest(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new Error("Invitation unavailable");
  return createHash("sha256")
    .update("unitrally:invitation:v1\0")
    .update(token)
    .digest("hex");
}
export interface LockedInvitation {
  id: string;
  recipientEmail: string;
  digest: string;
  expiresAt: number;
  consumed: boolean;
  revoked: boolean;
  superseded: boolean;
}
export interface InvitationTransaction {
  lockByDigest(digest: string): Promise<LockedInvitation | null>;
  /** Rechecks stored inviter, current grants/ceilings, target suspension and ancestors under locks. */
  reauthorizeStoredIntent(
    invite: LockedInvitation,
    principal: Principal,
  ): Promise<boolean>;
  consumeAndGrant(
    invite: LockedInvitation,
    principal: Principal,
  ): Promise<void>;
  appendAudit(invite: LockedInvitation, principal: Principal): Promise<void>;
}
/** No production adapter until DB helper/lock review. Callback MUST be one transaction. */
export async function acceptInvitation(
  transaction: <T>(
    work: (tx: InvitationTransaction) => Promise<T>,
  ) => Promise<T>,
  principal: Principal,
  token: string,
  now = Date.now(),
) {
  assertPrincipal(principal);
  const digest = invitationDigest(token);
  return transaction(async (tx) => {
    const invite = await tx.lockByDigest(digest);
    // Deliberately exact comparison: no unapproved email canonicalization policy.
    if (
      !invite ||
      invite.recipientEmail !== principal.email ||
      !/^[a-f0-9]{64}$/.test(invite.digest) ||
      !timingSafeEqual(
        Buffer.from(digest, "hex"),
        Buffer.from(invite.digest, "hex"),
      ) ||
      !Number.isFinite(invite.expiresAt) ||
      invite.expiresAt <= now ||
      invite.consumed ||
      invite.revoked ||
      invite.superseded ||
      !(await tx.reauthorizeStoredIntent(invite, principal))
    )
      throw new Error("Invitation unavailable");
    await tx.consumeAndGrant(invite, principal);
    await tx.appendAudit(invite, principal);
    return { accepted: true as const };
  });
}
