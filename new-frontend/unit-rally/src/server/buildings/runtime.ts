import "server-only";
import type { BuildingRepository } from "../../lib/buildings/contracts";
import type { Principal } from "../auth/session-contract";
import { getApprovedDevelopmentApplication } from "../development/approved-binding";
/** Separate activation review must bind fresh Auth and restricted DB transport.
 * No environment variable, owner credential or demo repository enables this. */
export function getBuildingRepository(
  _principal: Principal,
): BuildingRepository | null {
  return (
    getApprovedDevelopmentApplication()?.routes.building(_principal) ?? null
  );
}
