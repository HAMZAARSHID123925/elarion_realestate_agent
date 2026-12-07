import "server-only";
import type { AuthRuntime } from "./restricted-runtime";
import { getApprovedDevelopmentApplication } from "../development/approved-binding";

/** Deliberate code interlock. No environment flag can activate unreviewed DB access.
 * Replace only in a separately approved activation change after live security tests. */
export function getAuth(): AuthRuntime | null {
  return getApprovedDevelopmentApplication()?.auth ?? null;
}
