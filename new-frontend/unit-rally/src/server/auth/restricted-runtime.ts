import "server-only";
import { withRestrictedAuthDatabase } from "./database";
import { createAuth, type SecurityEmail } from "./auth-factory";
import { createOwnershipDatabase } from "./ownership-database";
import {
  activateCompany,
  getCompanyAccess,
  type SecurityConnection,
} from "./company-operations";
import { acceptInvitedMembership } from "./accept-membership";
import type { SessionReader } from "./session-contract";
import type { OnboardingRuntime } from "./onboarding-http";

export interface AuthRuntime {
  handler(request: Request): Promise<Response>;
  api: { getSession: SessionReader };
}
export interface AuthSettings {
  secret: string;
  origin: string;
  deliverEmail: (message: SecurityEmail) => Promise<void>;
  allow: OnboardingRuntime["allow"];
  sessionExpiresIn?: number;
  sessionUpdateAge?: number;
}
/** Request-scoped SDK/Drizzle binding: no adapter outlives its verified checkout.
 * Constructing this object opens no socket. No admin URL or credential fallback. */
export function createRestrictedAuthRuntime(
  settings: AuthSettings,
): AuthRuntime {
  return {
    handler: async (request) => {
      let allowed = false;
      try {
        allowed = await settings.allow(request, new URL(request.url).pathname);
      } catch {
        /* Fail closed. */
      }
      if (!allowed)
        return Response.json(
          { error: "Try again later" },
          { status: 429, headers: { "Cache-Control": "no-store" } },
        );
      return withRestrictedAuthDatabase((db) =>
        createAuth(db, settings).handler(request),
      );
    },
    api: {
      getSession: (input) =>
        withRestrictedAuthDatabase((db) =>
          createAuth(db, settings).api.getSession(input),
        ),
    },
  };
}
/** Complete composition, still unreferenced by activation interlocks. A durable
 * limiter and approved provider are REQUIRED dependencies, never permissive defaults. */
export function createPreparedOnboardingRuntime(
  settings: AuthSettings,
  connection: SecurityConnection,
): OnboardingRuntime {
  const auth = createRestrictedAuthRuntime(settings),
    ownership = createOwnershipDatabase(settings);
  return {
    origin: settings.origin,
    access: (principal, companyId) =>
      getCompanyAccess(connection, principal, companyId),
    allow: settings.allow,
    readSession: auth.api.getSession,
    request: ownership.request,
    enroll: ownership.enroll,
    accept: (principal, companyId, token, kind) =>
      kind === "provisioning"
        ? activateCompany(connection, principal, companyId, token)
        : acceptInvitedMembership({
            ...connection,
            principal,
            companyId,
            token,
          }),
  };
}
