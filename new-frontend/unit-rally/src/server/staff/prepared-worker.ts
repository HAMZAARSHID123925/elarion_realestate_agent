import "server-only";
import { readActivationConfiguration } from "../auth/activation-configuration";
import { readDeliveryKeyring } from "../activation/keyring";
import { readMailConfiguration } from "./mail-configuration";
import { createMailConnection } from "./mail-connection";
import { createInvitationWorker } from "./delivery-worker";
import { createResendTransport } from "./resend-transport";
/** Only explicit reviewed operator composition may call this. Credentials alone
 * never register a job, route, cron or background process. No import-time activity. */
export function createPreparedInvitationWorker(
  env: Readonly<Record<string, string | undefined>>,
) {
  const mail = readMailConfiguration(env);
  if (!mail) return null;
  const security = readActivationConfiguration(env);
  const keys = readDeliveryKeyring(env.UNITRALLY_DELIVERY_KEYRING, [
    security.context.key,
    security.rateLimitKey,
    Buffer.from(security.secret, "utf8"),
  ]);
  return createInvitationWorker({
    ...createMailConnection(mail),
    delivery: {
      origin: security.origin,
      key: keys.lookup,
      send: createResendTransport({
        from: mail.from,
        apiKey: mail.apiKey,
        origin: security.origin,
      }),
    },
  });
}
