import { z } from "zod";
import { getOnboardingRuntime } from "@/server/auth/onboarding-runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const runtime = getOnboardingRuntime(),
    headers = { "Cache-Control": "no-store" };
  if (!runtime)
    return Response.json(
      { error: "Security activation pending" },
      { status: 503, headers },
    );
  const parsed = z
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("companyId"));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid company reference" },
      { status: 400, headers },
    );
  let principal;
  try {
    principal = await resolvePrincipal(runtime.readSession, request.headers);
  } catch {
    return Response.json(
      { error: "Sign-in required" },
      { status: 401, headers },
    );
  }
  try {
    return Response.json(await runtime.access(principal, parsed.data), {
      headers,
    });
  } catch {
    return Response.json({ error: "Access denied" }, { status: 403, headers });
  }
}
