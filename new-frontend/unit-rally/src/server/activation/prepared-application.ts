import "server-only";
import {
  createPreparedOnboardingRuntime,
  createRestrictedAuthRuntime,
  type AuthSettings,
} from "../auth/restricted-runtime";
import type { SecurityConnection } from "../auth/company-operations";
import type { InvitationOutbox } from "../staff/postgres-repository";
import { createPreparedOperations } from "./operations";

/** Local composition entry point for separately approved activation. No import-
 * time client, env activation flag or route registration. Sender, durable limiter,
 * restricted transport and tenant-specific key/outbox binding are explicit trusted
 * dependencies. The existing getAuth/get*Runtime interlocks remain unchanged. */
export function createPreparedApplication(input: {
  auth: AuthSettings;
  connection: SecurityConnection;
  outboxForCompany: (companyId: string) => InvitationOutbox | null;
}) {
  const auth = createRestrictedAuthRuntime(input.auth);
  return {
    auth,
    onboarding: createPreparedOnboardingRuntime(input.auth, input.connection),
    operations: createPreparedOperations({
      readSession: auth.api.getSession,
      connection: input.connection,
      outboxForCompany: input.outboxForCompany,
    }),
  };
}
