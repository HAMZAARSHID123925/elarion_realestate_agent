import { readConnectionOptions } from "../../lib/db/environment";
import { canonicalEmail } from "../auth/security-defaults";
/** Inactive unless explicitly composed after approval; no sender/network here. */
export function readMailConfiguration(
  env: Readonly<Record<string, string | undefined>>,
) {
  const keys = [
    "DATABASE_URL_MAIL",
    "SECURITY_EMAIL_TRANSPORT",
    "SECURITY_EMAIL_FROM",
    "SECURITY_EMAIL_API_KEY",
  ] as const;
  if (keys.every((k) => !env[k])) return null;
  try {
    if (
      keys.some((k) => !env[k]?.trim()) ||
      env.SECURITY_EMAIL_TRANSPORT !== "resend" ||
      env.SECURITY_EMAIL_API_KEY!.length < 16
    )
      throw new Error();
    const connection = readConnectionOptions(
      { DATABASE_URL: env.DATABASE_URL_MAIL },
      "application",
    );
    const runtime = readConnectionOptions(env, "application");
    if (
      connection.user !== "unitrally_mail_runtime" ||
      connection.database !== "neondb" ||
      connection.host !== runtime.host ||
      connection.database !== runtime.database
    )
      throw new Error();
    return {
      connection,
      from: canonicalEmail(env.SECURITY_EMAIL_FROM!),
      apiKey: env.SECURITY_EMAIL_API_KEY!,
    };
  } catch {
    throw new Error(
      "Incomplete or unsafe restricted mail configuration; no delivery activated",
    );
  }
}
