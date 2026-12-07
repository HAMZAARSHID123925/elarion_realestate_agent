import { assertPrincipal, type Principal } from "./session-contract";
import { permits, type AuthoritySnapshot } from "./authorization";
import {
  permitsDelegation,
  type DelegationEvidence,
  type PermissionKey,
} from "./permission-contract";
export interface AuthorizationRepository {
  /** Fresh DB evidence inside the current transaction; no caller-supplied claims/cache. */
  load(subject: string, company: string): Promise<AuthoritySnapshot | null>;
}
export async function requirePermission(
  repo: AuthorizationRepository,
  actor: Principal,
  request: {
    companyId: string;
    propertyId: string | null;
    permission: PermissionKey;
  },
) {
  assertPrincipal(actor);
  const s = await repo.load(actor.subject, request.companyId);
  if (
    !s ||
    !permits(
      s,
      actor.subject,
      request.companyId,
      request.propertyId,
      request.permission,
      Date.now(),
    )
  )
    throw new Error("Access denied");
}
export function requireDelegation(e: DelegationEvidence) {
  if (!permitsDelegation(e)) throw new Error("Delegation denied");
}
