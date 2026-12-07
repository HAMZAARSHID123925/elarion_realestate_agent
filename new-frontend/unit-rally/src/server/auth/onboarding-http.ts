import { z } from "zod";
import {
  resolvePrincipal,
  type SessionReader,
  type Principal,
} from "./session-contract";
import { securityDefaults } from "./security-defaults";
import type { CompanyAccess } from "./company-operations";

const capability = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const company = z.uuid();
const schemas = {
  request: z.object({ capability }).strict(),
  enroll: z
    .object({
      capability,
      challenge: capability,
      name: z.string().trim().min(1).max(200),
      password: z
        .string()
        .min(securityDefaults.minPasswordLength)
        .max(securityDefaults.maxPasswordLength),
    })
    .strict(),
  accept: z
    .object({
      capability,
      companyId: company,
      kind: z.enum(["invitation", "provisioning"]),
    })
    .strict(),
} as const;
export interface OnboardingRuntime {
  access(principal: Principal, companyId: string): Promise<CompanyAccess>;
  origin: string;
  /** Must be a durable limiter with reviewed proxy/IP policy, not a request boolean. */
  allow(request: Request, action: string): Promise<boolean>;
  readSession: SessionReader;
  request(capability: string): Promise<void>;
  enroll(
    capability: string,
    challenge: string,
    name: string,
    password: string,
  ): Promise<unknown>;
  accept(
    principal: Principal,
    companyId: string,
    capability: string,
    kind: "invitation" | "provisioning",
  ): Promise<unknown>;
}
function reply(status: number, message: string) {
  return Response.json(
    { message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
/** Dependency injection is server-only composition, never a client activation flag. */
export function createOnboardingHandler(runtime: OnboardingRuntime | null) {
  return async (request: Request, action: string) => {
    if (!Object.hasOwn(schemas, action) || request.method !== "POST")
      return reply(404, "Not found");
    if (!runtime)
      return reply(503, "Account activation is awaiting security approval");
    if (
      new URL(request.url).origin !== runtime.origin ||
      request.headers.get("origin") !== runtime.origin ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return reply(403, "Request denied");
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return reply(415, "JSON required");
    try {
      if (!(await runtime.allow(request, action)))
        return reply(429, "Try again later");
    } catch {
      return reply(503, "Account activation unavailable");
    }
    let body: unknown;
    try {
      // Bound actual streamed bytes, not an untrusted Content-Length declaration.
      const reader = request.body?.getReader();
      if (!reader) throw new Error();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        for (;;) {
          const result = await reader.read();
          if (result.done) break;
          bytes += result.value.byteLength;
          if (bytes > 8192) throw new Error();
          chunks.push(result.value);
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return reply(400, "Invalid request");
    }
    if (action === "request") {
      const parsed = schemas.request.safeParse(body);
      if (!parsed.success) return reply(400, "Invalid request");
      try {
        await runtime.request(parsed.data.capability);
      } catch {
        /* No account/intent or email-provider disclosure. */
      }
      return reply(
        202,
        "If the invitation is eligible, ownership instructions will be sent to its recorded recipient.",
      );
    }
    if (action === "enroll") {
      const parsed = schemas.enroll.safeParse(body);
      if (!parsed.success) return reply(400, "Check the activation fields");
      try {
        await runtime.enroll(
          parsed.data.capability,
          parsed.data.challenge,
          parsed.data.name,
          parsed.data.password,
        );
        return reply(
          200,
          "Identity activated. Sign in before accepting company access. Existing accounts should sign in or reset their password.",
        );
      } catch {
        return reply(
          403,
          "Activation unavailable. Existing recipients should sign in or recover their password. A new ownership link may be required.",
        );
      }
    }
    const parsed = schemas.accept.safeParse(body);
    if (!parsed.success) return reply(400, "Invalid request");
    let principal: Principal;
    try {
      principal = await resolvePrincipal(runtime.readSession, request.headers);
    } catch {
      return reply(401, "A fresh verified sign-in is required");
    }
    try {
      await runtime.accept(
        principal,
        parsed.data.companyId,
        parsed.data.capability,
        parsed.data.kind,
      );
      return reply(
        200,
        "Company access confirmed. Open your authorized workspace.",
      );
    } catch {
      return reply(
        403,
        "Company access could not be confirmed. Contact the inviting administrator; do not retry an uncertain operation automatically.",
      );
    }
  };
}
