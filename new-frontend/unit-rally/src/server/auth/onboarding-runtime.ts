import "server-only";
import type { OnboardingRuntime } from "./onboarding-http";
import { getApprovedDevelopmentApplication } from "../development/approved-binding";
/** Deliberate interlock: replacing this requires the consolidated activation review.
 * No environment variable, fixture route or migration credential can enable it. */
export function getOnboardingRuntime(): OnboardingRuntime | null {
  return getApprovedDevelopmentApplication()?.onboarding ?? null;
}
