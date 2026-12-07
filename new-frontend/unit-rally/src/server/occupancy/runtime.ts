import "server-only";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import type { createOccupancyService } from "./service";
/** No environment flag, fallback credentials, Phase 1 permission reuse or demo substitution.
 * Phase 2 permissions/RLS activation requires a separate approved package. */
export function getOccupancyService(
  principal: Principal,
): ReturnType<typeof createOccupancyService> | null {
  assertPrincipal(principal);
  return null;
}
