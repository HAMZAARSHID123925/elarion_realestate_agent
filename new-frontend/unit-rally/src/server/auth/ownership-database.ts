import "server-only";
import { sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { withRestrictedAuthDatabase } from "./database";
import { createAuth, type SecurityEmail } from "./auth-factory";
import {
  challengeDigest,
  consumeDatabaseOwnership,
  enrollInvitedIdentity,
} from "./enrollment";
import { canonicalEmail } from "./security-defaults";
import { databaseInstant } from "./database-instant";

/** Prepared concrete adapter. No import-time connection, transport or activation. */
export function createOwnershipDatabase(settings: {
  secret: string;
  origin: string;
  deliverEmail: (message: SecurityEmail) => Promise<void>;
}) {
  const origin = new URL(settings.origin);
  if (origin.protocol !== "https:" || origin.origin !== settings.origin)
    throw new Error("Trusted HTTPS origin required");
  return {
    async request(capability: string) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(capability))
        throw new Error("Invitation unavailable");
      const challenge = randomBytes(32).toString("base64url"),
        digest = challengeDigest(challenge);
      const evidence = await withRestrictedAuthDatabase(async (db) => {
        const rows = (
          await db.execute(
            sql`SELECT * FROM unitrally_security.begin_ownership(${capability}::text,${digest}::text)`,
          )
        ).rows;
        if (
          rows.length !== 1 ||
          typeof rows[0]?.recipient_email !== "string" ||
          !Number.isFinite(databaseInstant(rows[0]?.expires_at)) ||
          databaseInstant(rows[0]?.expires_at) <= Date.now()
        )
          throw new Error("Missing ownership evidence");
        if (
          typeof rows[0].company_id !== "string" ||
          !["invitation", "provisioning"].includes(String(rows[0].intent_kind))
        )
          throw new Error("Missing ownership scope");
        return {
          email: canonicalEmail(rows[0].recipient_email),
          companyId: rows[0].company_id,
          kind: String(rows[0].intent_kind),
        };
      });
      const link = new URL("/activate", origin);
      // Fragment stays out of HTTP access logs/referrers; the page clears it immediately.
      link.hash = new URLSearchParams({
        capability,
        challenge,
        companyId: evidence.companyId,
        kind: evidence.kind,
      }).toString();
      await settings.deliverEmail({
        kind: "verification",
        recipient: evidence.email,
        url: link.toString(),
      });
      // Delivery failure leaves no company authority. Reissue revokes the previous challenge.
    },
    async enroll(
      capability: string,
      challenge: string,
      name: string,
      password: string,
    ) {
      return withRestrictedAuthDatabase((db) =>
        db.transaction(async (tx) => {
          const proof = await consumeDatabaseOwnership(
            async (token, digest) =>
              (
                await tx.execute(
                  sql`SELECT * FROM unitrally_security.consume_ownership(${token}::text,${digest}::text)`,
                )
              ).rows,
            capability,
            challenge,
          );
          return enrollInvitedIdentity(
            createAuth(tx, settings),
            proof,
            name,
            password,
          );
        }),
      );
    },
  };
}
