import "server-only";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import type { createBillingService } from "./service";
/** No live permissions, payer/numbering policy or trusted Phase 3 provider approved. */
export function getBillingService(
  principal: Principal,
): ReturnType<typeof createBillingService> | null {
  assertPrincipal(principal);
  return null;
}
