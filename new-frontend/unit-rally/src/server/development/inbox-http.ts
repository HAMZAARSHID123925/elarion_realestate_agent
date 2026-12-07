import { z } from "zod";
import { resolvePrincipal, type SessionReader } from "../auth/session-contract";
import type { SecurityEmail } from "../auth/auth-factory";

/** Explicit synthetic bootstrap-operator capability. Never company/staff authority.
 * The operator can inspect synthetic links only for the approved development lease;
 * revoke its Auth sessions to withdraw this utility. No anonymous/public inbox. */
export async function developmentInbox(
  request: Request,
  runtime: {
    origin: string;
    expiresAt: number;
    readSession: SessionReader;
    take: (
      recipient: string,
      kind: SecurityEmail["kind"],
    ) => SecurityEmail | null;
  } | null,
) {
  const reply = (status: number, body: object) =>
    Response.json(body, {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  if (
    process.env.NODE_ENV === "production" ||
    !runtime ||
    !Number.isFinite(runtime.expiresAt) ||
    runtime.expiresAt <= Date.now()
  )
    return reply(404, { message: "Unavailable" });
  try {
    const origin = new URL(runtime.origin);
    if (
      request.method !== "POST" ||
      new URL(request.url).origin !== runtime.origin ||
      request.headers.get("origin") !== runtime.origin ||
      origin.protocol !== "https:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
    )
      throw new Error();
    const actor = await resolvePrincipal(runtime.readSession, request.headers);
    if (
      actor.subject !== "70000000-0000-4000-8000-000000000001" ||
      actor.email !== "development.operator@example.invalid"
    )
      throw new Error();
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        bytes += result.value.byteLength;
        if (bytes > 1024) throw new Error();
        chunks.push(result.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    const text = Buffer.concat(chunks).toString("utf8");
    const input = z
      .object({
        recipient: z.email().endsWith("@example.invalid"),
        kind: z.enum(["invitation", "verification", "password-reset"]),
      })
      .strict()
      .parse(JSON.parse(text));
    const message = runtime.take(input.recipient, input.kind);
    return reply(
      message ? 200 : 404,
      message
        ? { mode: "SYNTHETIC_LOCAL_ONLY", message }
        : { message: "Unavailable" },
    );
  } catch {
    return reply(403, { message: "Unavailable" });
  }
}
