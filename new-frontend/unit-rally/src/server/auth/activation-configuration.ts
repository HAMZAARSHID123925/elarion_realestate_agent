import { readContextConfiguration } from "./context-configuration";
import { readAuthConnectionOptions } from "./environment";
import { readRuntimeConnectionOptions } from "../../lib/db/environment";
/** Validate server configuration ONLY; not an activation switch or connection. */
export function readActivationConfiguration(
  env: Readonly<Record<string, string | undefined>>,
) {
  try {
    const secret = env.BETTER_AUTH_SECRET,
      origin = new URL(env.BETTER_AUTH_URL ?? "");
    if (
      !secret ||
      secret.length < 32 ||
      origin.protocol !== "https:" ||
      origin.origin !== env.BETTER_AUTH_URL ||
      !/^[a-fA-F0-9]{64}$/.test(env.SECURITY_RATE_LIMIT_KEY ?? "")
    )
      throw new Error();
    if (
      env.SECURITY_RATE_LIMIT_KEY?.toLowerCase() ===
        env.UNITRALLY_CONTEXT_KEY?.toLowerCase() ||
      secret === env.UNITRALLY_CONTEXT_KEY ||
      secret === env.SECURITY_RATE_LIMIT_KEY
    )
      throw new Error();
    const auth = readAuthConnectionOptions(env),
      runtime = readRuntimeConnectionOptions(env);
    if (
      auth.host !== runtime.host ||
      auth.database !== runtime.database ||
      runtime.database !== "neondb"
    )
      throw new Error();
    return {
      secret,
      origin: origin.origin,
      context: readContextConfiguration(env),
      rateLimitKey: Buffer.from(env.SECURITY_RATE_LIMIT_KEY!, "hex"),
    };
  } catch {
    throw new Error(
      "Incomplete or unsafe security activation configuration. Review server-only Auth/runtime URLs, HTTPS origin and separate Auth/context/rate-limit keys.",
    );
  }
}
