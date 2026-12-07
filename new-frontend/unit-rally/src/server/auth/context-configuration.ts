import type { ContextConfiguration } from "./identity-context";
import { securityDefaults } from "./security-defaults";
/** Fail closed. Does not generate, persist, print or fetch keys. */
export function readContextConfiguration(
  env: Readonly<Record<string, string | undefined>>,
): ContextConfiguration {
  const keyId = env.UNITRALLY_CONTEXT_KEY_ID,
    key = env.UNITRALLY_CONTEXT_KEY;
  if (
    !keyId ||
    !/^[A-Za-z0-9_-]{1,32}$/.test(keyId) ||
    !key ||
    !/^[a-fA-F0-9]{64}$/.test(key)
  )
    throw new Error("Missing or invalid server identity signing configuration");
  return {
    keyId,
    key: Buffer.from(key, "hex"),
    lifetimeSeconds: securityDefaults.contextExpiresIn,
    database: "neondb",
  };
}
