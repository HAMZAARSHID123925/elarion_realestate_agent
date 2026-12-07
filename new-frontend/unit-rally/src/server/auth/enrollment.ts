import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { canonicalEmail, securityDefaults } from "./security-defaults";
import type { createAuth } from "./auth-factory";
import { runWithTransaction } from "@better-auth/core/context";
import { databaseInstant } from "./database-instant";

interface Proof {
  readonly inviteId: string;
  readonly email: string;
  readonly expiresAt: number;
}
const proofs = new WeakSet<object>();
const enrollment = new AsyncLocalStorage<{ email: string; subject?: string }>();
/** Trusted, restricted RPC evidence only; never deserialize evidence from HTTP. */
export async function consumeDatabaseOwnership(
  consume: (
    inviteToken: string,
    digest: string,
  ) => Promise<Record<string, unknown>[]>,
  inviteToken: string,
  challengeToken: string,
): Promise<Proof> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(inviteToken))
    throw new Error("Verification unavailable");
  const rows = await consume(inviteToken, challengeDigest(challengeToken));
  const row = rows.length === 1 ? rows[0] : undefined;
  const expiry = databaseInstant(row?.expires_at);
  if (
    !row ||
    typeof row.invite_id !== "string" ||
    typeof row.recipient_email !== "string" ||
    !Number.isFinite(expiry) ||
    expiry <= Date.now()
  )
    throw new Error("Verification unavailable");
  const proof = Object.freeze({
    inviteId: row.invite_id,
    email: canonicalEmail(row.recipient_email),
    expiresAt: expiry,
  });
  proofs.add(proof);
  return proof;
}
export interface OwnershipTransaction {
  /** Must lock one unconsumed challenge bound to this invitation and its recorded email. */
  lockChallenge(
    inviteToken: string,
    challengeDigest: string,
  ): Promise<{
    inviteId: string;
    email: string;
    expiresAt: number;
    consumed: boolean;
    revoked: boolean;
  } | null>;
  reauthorize(inviteId: string): Promise<boolean>;
  consumeChallenge(inviteId: string, challengeDigest: string): Promise<void>;
}
export const challengeDigest = (token: string) => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token))
    throw new Error("Verification unavailable");
  return createHash("sha256")
    .update("unitrally:email-ownership:v1\0")
    .update(token)
    .digest("hex");
};
/** No HTTP claims mint this capability. Adapter must supply locked, trusted intent. */
export async function verifyEnrollmentOwnership(
  transaction: <T>(
    work: (tx: OwnershipTransaction) => Promise<T>,
  ) => Promise<T>,
  inviteToken: string,
  challengeToken: string,
): Promise<Proof> {
  const digest = challengeDigest(challengeToken);
  if (!/^[A-Za-z0-9_-]{43}$/.test(inviteToken))
    throw new Error("Verification unavailable");
  return transaction(async (tx) => {
    const c = await tx.lockChallenge(inviteToken, digest);
    if (
      !c ||
      c.consumed ||
      c.revoked ||
      !Number.isFinite(c.expiresAt) ||
      c.expiresAt <= Date.now() ||
      !(await tx.reauthorize(c.inviteId))
    )
      throw new Error("Verification unavailable");
    await tx.consumeChallenge(c.inviteId, digest);
    const proof = Object.freeze({
      inviteId: c.inviteId,
      email: canonicalEmail(c.email),
      expiresAt: c.expiresAt,
    });
    proofs.add(proof);
    return proof;
  });
}
export function permitUserCreation(user: {
  email: string;
  emailVerified?: boolean;
}) {
  const cap = enrollment.getStore();
  return (
    !!cap &&
    user.emailVerified === true &&
    canonicalEmail(user.email) === cap.email
  );
}
export function permitCredentialCreation(account: {
  userId: string;
  providerId: string;
}) {
  const cap = enrollment.getStore();
  return (
    !!cap?.subject &&
    account.userId === cap.subject &&
    account.providerId === "credential"
  );
}
/** Run INSIDE the restricted Auth adapter transaction. Never overwrite an existing account.
 * The separate company activation transaction consumes the invite only after fresh sign-in. */
export async function enrollInvitedIdentity(
  auth: ReturnType<typeof createAuth>,
  proof: Proof,
  name: string,
  password: string,
) {
  if (!proofs.has(proof) || proof.expiresAt <= Date.now())
    throw new Error("Verified invitation required");
  proofs.delete(proof);
  if (
    !name.trim() ||
    password.length < securityDefaults.minPasswordLength ||
    password.length > securityDefaults.maxPasswordLength
  )
    throw new Error("Invalid enrollment fields");
  const context = await auth.$context;
  return runWithTransaction(context.adapter, () =>
    enrollment.run({ email: proof.email }, async () => {
      if (await context.internalAdapter.findUserByEmail(proof.email))
        throw new Error(
          "Existing recipient must sign in or reset their password",
        );
      const user = await context.internalAdapter.createUser(
        {
          email: proof.email,
          name: name.trim(),
          emailVerified: true,
        },
        { method: "email-password" },
      );
      if (!user) throw new Error("Enrollment denied");
      enrollment.getStore()!.subject = user.id;
      const hash = await context.password.hash(password);
      const account = await context.internalAdapter.createAccount({
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: hash,
      });
      if (!account) throw new Error("Credential enrollment denied");
      return { subject: user.id, inviteId: proof.inviteId };
    }),
  );
}
