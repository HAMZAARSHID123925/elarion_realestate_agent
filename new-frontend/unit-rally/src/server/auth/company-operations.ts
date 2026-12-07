import {
  signContext,
  type ContextConfiguration,
  type DatabasePurpose,
} from "./identity-context";
import { assertPrincipal, type Principal } from "./session-contract";
import type { BoundClient } from "./transaction";
import { canonicalEmail } from "./security-defaults";
import { z } from "zod";
import { isPermissionKey } from "./permission-contract";

export interface SecurityConnection {
  acquire(): Promise<BoundClient>;
  verify(client: BoundClient): Promise<void>;
  context: ContextConfiguration;
}
/** Fixed RPC statements only. Neither the browser nor callers provide SQL identifiers. */
const operations = {
  revokeGrant: "SELECT unitrally_security.revoke_property_grant($1::uuid)",
  revokeInvite: "SELECT unitrally_security.revoke_invitation($1::uuid)",
  access: "SELECT unitrally_security.self_access()::text AS result",
  prepare:
    "SELECT unitrally_security.prepare_company($1::uuid,$2::text,$3::text,$4::uuid,$5::text,$6::timestamptz,$7::text,$8::text) AS result",
  activate: "SELECT unitrally_security.activate_company($1::text) AS result",
  revoke: "SELECT unitrally_security.revoke_membership($1::uuid)",
  invite:
    "SELECT unitrally_security.issue_invitation($1::uuid,$2::text,$3::text,$4::uuid,$5::uuid,$6::timestamptz,$7::timestamptz,$8::timestamptz) AS result",
} as const;
async function operate(
  connection: SecurityConnection,
  principal: Principal,
  companyId: string,
  purpose: DatabasePurpose,
  operation: keyof typeof operations,
  values: unknown[],
) {
  assertPrincipal(principal);
  const client = await connection.acquire();
  let destroy = true;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await client.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='15s'");
    await connection.verify(client);
    const rows = (
      await client.query(
        "SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS xid",
      )
    ).rows;
    if (
      rows.length !== 1 ||
      typeof rows[0]?.pid !== "number" ||
      typeof rows[0]?.xid !== "string"
    )
      throw new Error("Missing transaction evidence");
    const envelope = signContext(
      principal,
      { companyId, permission: purpose },
      { pid: rows[0].pid, xid: rows[0].xid },
      connection.context,
    );
    await client.query(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [envelope.payload, envelope.mac],
    );
    const evidence = (await client.query(operations[operation], values)).rows;
    if (
      evidence.length !== 1 ||
      (!operation.startsWith("revoke") &&
        typeof evidence[0]?.result !== "string")
    )
      throw new Error("Missing operation evidence");
    await client.query("COMMIT");
    destroy = false;
    return evidence[0]?.result as string | undefined;
  } catch {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* Destroy failed or uncertain checkout. */
    }
    throw new Error(
      "Security operation failed. Reconcile uncertain commits before retrying.",
    );
  } finally {
    client.release(destroy);
  }
}
export interface ProvisioningIntent {
  companyId: string;
  requestId: string;
  email: string;
  name: string;
  recipeId: string;
  capabilityDigest: string;
  expiresAt: Date;
  kind: "create" | "recovery";
  reasonRef: string;
}
export async function prepareCompany(
  connection: SecurityConnection,
  operator: Principal,
  intent: ProvisioningIntent,
) {
  if (
    !Number.isFinite(intent.expiresAt.getTime()) ||
    !/^[a-f0-9]{64}$/.test(intent.capabilityDigest)
  )
    throw new Error("Invalid provisioning intent");
  return operate(
    connection,
    operator,
    intent.companyId,
    "company.provision.prepare",
    "prepare",
    [
      intent.requestId,
      canonicalEmail(intent.email),
      intent.name,
      intent.recipeId,
      intent.capabilityDigest,
      intent.expiresAt.toISOString(),
      intent.kind,
      intent.reasonRef,
    ],
  );
}
export async function activateCompany(
  connection: SecurityConnection,
  recipient: Principal,
  companyId: string,
  capability: string,
) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(capability))
    throw new Error("Activation unavailable");
  return {
    companyId: await operate(
      connection,
      recipient,
      companyId,
      "company.provision",
      "activate",
      [capability],
    ),
  };
}
export async function revokeMembership(
  connection: SecurityConnection,
  actor: Principal,
  companyId: string,
  membershipId: string,
) {
  await operate(
    connection,
    actor,
    companyId,
    "company.members.manage",
    "revoke",
    [membershipId],
  );
}
export async function issueCompanyInvitation(
  connection: SecurityConnection,
  actor: Principal,
  intent: {
    companyId: string;
    requestId: string;
    email: string;
    capabilityDigest: string;
    roleId: string;
    propertyId: string | null;
    validFrom: Date;
    validTo: Date | null;
    expiresAt: Date;
    delegated: boolean;
  },
) {
  if (!/^[a-f0-9]{64}$/.test(intent.capabilityDigest))
    throw new Error("Invalid invitation intent");
  return operate(
    connection,
    actor,
    intent.companyId,
    intent.delegated ? "property.access.delegate" : "company.members.invite",
    "invite",
    [
      intent.requestId,
      canonicalEmail(intent.email),
      intent.capabilityDigest,
      intent.roleId,
      intent.propertyId,
      intent.validFrom.toISOString(),
      intent.validTo?.toISOString() ?? null,
      intent.expiresAt.toISOString(),
    ],
  );
}

const accessSchema = z.object({
  companyId: z.uuid(),
  companyName: z.string(),
  scopes: z
    .array(
      z.object({
        propertyId: z.uuid().nullable(),
        propertyName: z.string().nullable(),
        permission: z
          .string()
          .refine((key) => isPermissionKey(key) && key !== "audit.read"),
      }),
    )
    .max(1000),
});
export type CompanyAccess = z.infer<typeof accessSchema>;
export async function revokePropertyGrant(
  connection: SecurityConnection,
  actor: Principal,
  companyId: string,
  grantId: string,
  delegated: boolean,
) {
  await operate(
    connection,
    actor,
    companyId,
    delegated ? "property.access.delegate" : "property.access.manage",
    "revokeGrant",
    [grantId],
  );
}
export async function revokeCompanyInvitation(
  connection: SecurityConnection,
  actor: Principal,
  companyId: string,
  inviteId: string,
  delegated: boolean,
) {
  await operate(
    connection,
    actor,
    companyId,
    delegated ? "property.access.delegate" : "company.members.invite",
    "revokeInvite",
    [inviteId],
  );
}
export async function getCompanyAccess(
  connection: SecurityConnection,
  principal: Principal,
  companyId: string,
): Promise<CompanyAccess> {
  const raw = await operate(
    connection,
    principal,
    companyId,
    "access.self",
    "access",
    [],
  );
  const evidence = accessSchema.parse(JSON.parse(raw ?? "null"));
  if (evidence.companyId !== companyId.toLowerCase())
    throw new Error("Access denied");
  return evidence;
}
