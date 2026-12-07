import { z } from "zod";
import { readActivationConfiguration } from "../auth/activation-configuration";
import { readConnectionOptions } from "../../lib/db/environment";
import { readDeliveryKeyring } from "../activation/keyring";

/** Validation only: no secrets generated, connection opened or activation flag. */
export function readDevelopmentConfiguration(
  env: Readonly<Record<string, string | undefined>>,
) {
  try {
    if (env.NODE_ENV === "production" || process.env.NODE_ENV === "production")
      throw new Error();
    const security = readActivationConfiguration(env),
      origin = new URL(security.origin);
    const expiresAt = Date.parse(
      z.iso.datetime().parse(env.UNITRALLY_DEVELOPMENT_UNTIL),
    );
    if (
      !Number.isFinite(expiresAt) ||
      expiresAt <= Date.now() + 300000 ||
      expiresAt > Date.now() + 86400000
    )
      throw new Error();
    if (
      security.context.key.every((b) => b === 0) ||
      security.rateLimitKey.every((b) => b === 0)
    )
      throw new Error();
    if (!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
      throw new Error();
    const runtime = readConnectionOptions(env, "application");
    const auth = readConnectionOptions(
      { DATABASE_URL: env.DATABASE_URL_AUTH },
      "application",
    );
    const mail = readConnectionOptions(
      { DATABASE_URL: env.DATABASE_URL_MAIL },
      "application",
    );
    if (
      new Set([runtime.password, auth.password, mail.password]).size !== 3 ||
      [runtime.password, auth.password, mail.password].some(
        (password) =>
          password === security.secret ||
          password === env.UNITRALLY_CONTEXT_KEY ||
          password === env.SECURITY_RATE_LIMIT_KEY,
      ) ||
      mail.user !== "unitrally_mail_runtime" ||
      mail.host !== runtime.host ||
      mail.database !== runtime.database
    )
      throw new Error();
    // Local capture must never select an external transport as an implicit fallback.
    if (
      [
        "SECURITY_EMAIL_TRANSPORT",
        "SECURITY_EMAIL_API_KEY",
        "SECURITY_EMAIL_FROM",
      ].some((k) => env[k]?.trim())
    )
      throw new Error();
    const delivery = readDeliveryKeyring(env.UNITRALLY_DELIVERY_KEYRING, [
      security.context.key,
      security.rateLimitKey,
      Buffer.from(security.secret, "utf8"),
    ]);
    return { ...security, expiresAt, delivery, mail: { connection: mail } };
  } catch {
    throw new Error(
      "Development activation requires non-production loopback HTTPS, a valid UTC development lease, separate restricted runtime/Auth/mail URLs and isolated valid key material; external email must be unconfigured",
    );
  }
}
