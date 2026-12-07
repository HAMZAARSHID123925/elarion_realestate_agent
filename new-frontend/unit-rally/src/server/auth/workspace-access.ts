import "server-only";
import { headers } from "next/headers";
import { getOnboardingRuntime } from "./onboarding-runtime";
import { resolvePrincipal } from "./session-contract";
/** Fresh database-verified self-access; never derives grants from route parameters. */
export async function readWorkspaceAccess(companyId: string) {
  const runtime = getOnboardingRuntime();
  if (!runtime) return null;
  try {
    const principal = await resolvePrincipal(
      runtime.readSession,
      await headers(),
    );
    return await runtime.access(principal, companyId);
  } catch {
    return null;
  }
}
