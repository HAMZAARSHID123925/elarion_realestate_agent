import { getAuth } from "@/server/auth/runtime";
import {
  authError,
  permittedAuthEndpoint,
  resetRequestResponse,
  publicSessionResponse,
} from "@/server/auth/http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request) {
  if (!permittedAuthEndpoint(request.method, new URL(request.url).pathname))
    return authError(404);
  const auth = getAuth();
  if (!auth) return authError(503);
  const reset =
    request.method === "POST" &&
    new URL(request.url).pathname === "/api/auth/request-password-reset";
  try {
    const response = await auth.handler(request);
    response.headers.set("Cache-Control", "no-store");
    if (
      request.method === "GET" &&
      new URL(request.url).pathname === "/api/auth/get-session"
    )
      return await publicSessionResponse(response);
    return reset ? resetRequestResponse(response) : response;
  } catch {
    return reset ? resetRequestResponse() : authError(503);
  }
}
export const GET = handle;
export const POST = handle;
