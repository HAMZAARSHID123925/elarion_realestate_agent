import { assertPrincipal, type Principal } from "./session-contract";
/** Named operator approval and bootstrap recipe are DB records, never request booleans. */
export interface ProvisioningTransaction {
  lockOperator(
    subject: string,
  ): Promise<{ active: boolean; approvedRecipeId: string | null } | null>;
  lockRequest(id: string): Promise<{
    operatorSubject: string;
    recipientEmail: string;
    completed: boolean;
  } | null>;
  lockRecipient(
    subject: string,
  ): Promise<{ email: string; verified: boolean; suspended: boolean } | null>;
  /** Must validate immutable owner-approved recipe, no inferred operational defaults. */
  createCompanyAndAdministrator(
    requestId: string,
    recipientSubject: string,
    recipeId: string,
  ): Promise<{ companyId: string }>;
  appendProvisioningAudit(
    requestId: string,
    operatorSubject: string,
    companyId: string,
  ): Promise<void>;
}
/** Coherent orchestration only. No production adapter or remote operator allowlist yet. */
export async function provisionCompany(
  transaction: <T>(
    work: (tx: ProvisioningTransaction) => Promise<T>,
  ) => Promise<T>,
  operator: Principal,
  recipient: Principal,
  requestId: string,
) {
  assertPrincipal(operator);
  assertPrincipal(recipient);
  return transaction(async (tx) => {
    const authority = await tx.lockOperator(operator.subject);
    if (!authority?.active || !authority.approvedRecipeId)
      throw new Error("Provisioning operator approval required");
    const request = await tx.lockRequest(requestId),
      target = await tx.lockRecipient(recipient.subject);
    if (
      !request ||
      request.completed ||
      request.operatorSubject !== operator.subject ||
      !target?.verified ||
      target.suspended ||
      target.email !== request.recipientEmail ||
      target.email !== recipient.email
    )
      throw new Error("Provisioning denied");
    const result = await tx.createCompanyAndAdministrator(
      requestId,
      recipient.subject,
      authority.approvedRecipeId,
    );
    await tx.appendProvisioningAudit(
      requestId,
      operator.subject,
      result.companyId,
    );
    return result;
  });
}
