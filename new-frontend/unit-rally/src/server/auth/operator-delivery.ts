import {
  prepareCompany,
  type ProvisioningIntent,
  type SecurityConnection,
} from "./company-operations";
import { invitationDigest } from "./invitations";
import type { Principal } from "./session-contract";
import type { SecurityEmail } from "./auth-factory";
import { canonicalEmail } from "./security-defaults";
/** Operator CLI/service building block. No public route, env bypass or automatic
 * capability replacement on retry. Caller retains the opaque capability securely
 * until delivery succeeds; only its digest is persisted in the DB. */
export async function stageCompanyAndDeliver(input: {
  connection: SecurityConnection;
  operator: Principal;
  intent: ProvisioningIntent;
  capability: string;
  origin: string;
  deliverEmail: (email: SecurityEmail) => Promise<void>;
}) {
  const origin = new URL(input.origin);
  if (
    origin.protocol !== "https:" ||
    origin.origin !== input.origin ||
    invitationDigest(input.capability) !== input.intent.capabilityDigest
  )
    throw new Error("Invalid operator delivery configuration");
  const requestId = await prepareCompany(
    input.connection,
    input.operator,
    input.intent,
  );
  const url = new URL("/activate", origin);
  url.hash = new URLSearchParams({
    capability: input.capability,
    companyId: input.intent.companyId,
    kind: "provisioning",
  }).toString();
  try {
    await input.deliverEmail({
      kind: "invitation",
      recipient: canonicalEmail(input.intent.email),
      url: url.toString(),
    });
  } catch {
    throw new Error(
      "Intent was staged; delivery unconfirmed. Reconcile and retry only the same immutable intent/capability.",
    );
  }
  return { requestId };
}
