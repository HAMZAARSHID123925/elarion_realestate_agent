export function permittedAuthEndpoint(
  method: string,
  pathname: string,
): boolean {
  return (
    (method === "GET" && pathname === "/api/auth/get-session") ||
    (method === "POST" &&
      [
        "/api/auth/sign-out",
        "/api/auth/sign-in/email",
        "/api/auth/request-password-reset",
        "/api/auth/reset-password",
      ].includes(pathname))
  );
}
export function authError(status: number) {
  return Response.json(
    {
      error:
        status === 404
          ? "Not found"
          : status === 401
            ? "Sign-in required"
            : "Authentication is not activated",
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
export function resetRequestResponse(response?: Response) {
  if (response && [403, 429].includes(response.status)) return response;
  return Response.json(
    {
      message:
        "If an eligible account exists, reset instructions will be sent.",
    },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
/** Browser session status is a minimal projection. Full SDK session evidence stays
 * server-side; never expose bearer tokens, IP addresses or adapter/internal fields. */
export async function publicSessionResponse(response: Response) {
  if (!response.ok) return authError(response.status === 401 ? 401 : 503);
  const value = (await response.json()) as unknown;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.delete("content-length");
  if (value === null) return Response.json(null, { headers });
  if (!value || typeof value !== "object")
    throw new Error("Invalid session response");
  const record = value as {
    user?: Record<string, unknown>;
    session?: Record<string, unknown>;
  };
  if (
    !record.user ||
    !record.session ||
    typeof record.user.id !== "string" ||
    typeof record.user.email !== "string" ||
    record.user.emailVerified !== true ||
    typeof record.session.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(record.session.expiresAt)) ||
    Date.parse(record.session.expiresAt) <= Date.now()
  )
    return Response.json(null, { headers });
  return Response.json(
    {
      user: {
        id: record.user.id,
        name: typeof record.user.name === "string" ? record.user.name : "",
        email: record.user.email,
        emailVerified: true,
      },
      session: { expiresAt: record.session.expiresAt },
    },
    { headers },
  );
}
