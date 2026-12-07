import "server-only";
import { createDevelopmentApplication } from "./application";
import { readDevelopmentAuthorization } from "./temp-authorization";

let active: ReturnType<typeof createDevelopmentApplication> | null = null;
let activeHash: string | undefined;
/** Development-only, operator-controlled private receipt. Absent/expired/drifted
 * receipt fails closed. Environment values alone cannot activate this binding.
 * Never create the receipt before separate founder approval and reconciliation. */
export function getApprovedDevelopmentApplication(): ReturnType<
  typeof createDevelopmentApplication
> | null {
  try {
    const a = readDevelopmentAuthorization();
    if (!active || activeHash !== a.packageSha256) {
      if (active) void active.close().catch(() => {});
      active = createDevelopmentApplication();
      activeHash = a.packageSha256;
    }
    if (active.expiresAt > Date.parse(a.expiresAt)) throw new Error();
    return active;
  } catch {
    if (active) void active.close().catch(() => {});
    active = null;
    activeHash = undefined;
    return null;
  }
}
