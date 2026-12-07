import { headers } from "next/headers";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { getBillingService } from "@/server/billing/runtime";
export async function GET() {
  const auth = getAuth();
  if (!auth)
    return Response.json(
      { error: "Phase 3 live access is not activated." },
      { status: 503 },
    );
  try {
    const p = await resolvePrincipal(auth.api.getSession, await headers());
    if (!getBillingService(p))
      return Response.json(
        { error: "Phase 3 policy and database activation required." },
        { status: 503 },
      );
  } catch {
    return Response.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }
  return Response.json({ error: "Unavailable" }, { status: 503 });
}
export const POST = GET;
