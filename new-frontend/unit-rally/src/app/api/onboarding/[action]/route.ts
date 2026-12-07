import { createOnboardingHandler } from "@/server/auth/onboarding-http";
import { getOnboardingRuntime } from "@/server/auth/onboarding-runtime";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
) {
  return createOnboardingHandler(getOnboardingRuntime())(
    request,
    (await context.params).action,
  );
}
