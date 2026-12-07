import "server-only";
import type { Principal } from "../auth/session-contract";
import type { createStaffPostgresRepository } from "./postgres-repository";
import { getApprovedDevelopmentApplication } from "../development/approved-binding";
/** No environment flag or owner URL may activate this security preparation. */
export function getStaffRuntime(
  principal: Principal,
): ReturnType<typeof createStaffPostgresRepository> | null {
  return getApprovedDevelopmentApplication()?.routes.staff(principal) ?? null;
}
