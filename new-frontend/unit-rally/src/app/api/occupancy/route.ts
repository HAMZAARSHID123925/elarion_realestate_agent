import { headers } from "next/headers";
import { getAuth } from "@/server/auth/runtime";
import { resolvePrincipal } from "@/server/auth/session-contract";
import { getOccupancyService } from "@/server/occupancy/runtime";
export async function GET() {
  const auth = getAuth();
  if (!auth)
    return Response.json(
      { error: "Phase 2 live access is not activated." },
      { status: 503 },
    );
  try {
    const principal = await resolvePrincipal(
      auth.api.getSession,
      await headers(),
    );
    if (!getOccupancyService(principal))
      return Response.json(
        { error: "Phase 2 permission and database activation required." },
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
