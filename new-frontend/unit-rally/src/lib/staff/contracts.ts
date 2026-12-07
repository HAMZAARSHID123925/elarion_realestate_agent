import { z } from "zod";
import type { PermissionKey } from "../../server/auth/permission-contract";
export const uuid = z.uuid().transform((v) => v.toLowerCase());
const instant = z.iso.datetime({ offset: true });
export const staffQuery = z
  .object({
    companyId: uuid,
    mode: z.enum(["company", "property"]),
    propertyId: uuid.nullable().default(null),
    targetId: uuid.nullable().default(null),
    search: z.string().trim().max(200).default(""),
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine(
    (q) => q.mode !== "property" || q.propertyId !== null,
    "Choose the delegated property.",
  );
export const staffCommand = z
  .object({
    companyId: uuid,
    requestId: uuid,
    operation: z.enum([
      "assign",
      "remove",
      "suspend",
      "resume",
      "revoke",
      "invite",
      "resend",
      "cancel",
    ]),
    propertyId: uuid.nullable().default(null),
    delegated: z.boolean().default(false),
    membershipId: uuid.optional(),
    roleId: uuid.optional(),
    grantId: uuid.optional(),
    invitationId: uuid.optional(),
    expectedVersion: z.number().int().positive().optional(),
    recipient: z
      .email()
      .transform((v) => v.trim().toLowerCase())
      .optional(),
    validFrom: instant.optional(),
    validTo: instant.nullable().optional(),
    expiresAt: instant.optional(),
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .strict()
  .superRefine((v, c) => {
    const need = (ok: unknown, message: string) => {
      if (!ok) c.addIssue({ code: "custom", message });
    };
    if (v.delegated)
      need(v.propertyId, "Delegated operations require a property.");
    if (["assign", "suspend", "resume", "revoke"].includes(v.operation))
      need(
        v.membershipId && v.expectedVersion,
        "Choose a current membership/version.",
      );
    if (v.operation === "assign")
      need(
        v.roleId && v.propertyId && v.validFrom && v.validTo !== undefined,
        "Choose a role/property and explicit interval.",
      );
    if (v.operation === "remove") need(v.grantId, "Choose a grant.");
    if (["cancel", "resend"].includes(v.operation))
      need(v.invitationId, "Choose an invitation.");
    if (v.operation === "invite")
      need(
        v.recipient &&
          v.roleId &&
          v.validFrom &&
          v.validTo !== undefined &&
          v.expiresAt,
        "Supply recipient, role and explicit grant/invitation dates.",
      );
    if (v.operation === "resend")
      need(v.expiresAt, "Supply a new invitation expiry.");
    if (["suspend", "resume", "revoke"].includes(v.operation))
      need(
        !v.delegated && v.reason && v.propertyId === null,
        "Company administration and a reason are required.",
      );
    if (v.validFrom && v.validTo)
      need(
        Date.parse(v.validTo) > Date.parse(v.validFrom),
        "Grant end must follow start.",
      );
  });
export const grantSchema = z.object({
  id: uuid,
  roleId: uuid,
  roleName: z.string(),
  propertyId: uuid.nullable(),
  propertyName: z.string().nullable(),
  validFrom: z.string(),
  validTo: z.string().nullable(),
  state: z.enum(["active", "scheduled", "expired", "revoked"]),
});
export const memberSchema = z.object({
  id: uuid,
  displayName: z.string(),
  state: z.enum(["active", "scheduled", "expired", "suspended", "revoked"]),
  version: z.number().int().positive(),
  grants: z.array(grantSchema),
});
export const staffPage = z.object({
  companyId: uuid,
  mode: z.enum(["company", "property"]),
  propertyId: uuid.nullable(),
  members: z.array(memberSchema).max(50),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive().max(50),
  invitations: z.array(
    z.object({
      id: uuid,
      recipient: z.string(),
      propertyId: uuid.nullable(),
      roleName: z.string(),
      state: z.enum([
        "pending",
        "expired",
        "accepted",
        "cancelled",
        "superseded",
      ]),
      expiresAt: z.string(),
    }),
  ),
  roles: z.array(z.object({ id: uuid, name: z.string() })),
  properties: z.array(z.object({ id: uuid, name: z.string() })),
  capabilities: z.object({
    directory: z.boolean(),
    invite: z.boolean(),
    assign: z.boolean(),
    manage: z.boolean(),
  }),
  auditAvailable: z.literal(false),
});
export const staffReceipt = z.object({
  companyId: uuid,
  requestId: uuid,
  id: uuid,
  operation: staffCommand.shape.operation,
});
export type StaffQuery = z.infer<typeof staffQuery>;
export type StaffCommand = z.infer<typeof staffCommand>;
export type StaffPage = z.infer<typeof staffPage>;
export type StaffReceipt = z.infer<typeof staffReceipt>;
export interface StaffRepository {
  list(q: StaffQuery): Promise<StaffPage>;
  mutate(c: StaffCommand): Promise<StaffReceipt>;
}
export type Result<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      code: "unavailable" | "invalid" | "denied" | "conflict" | "uncertain";
      message: string;
    };
export function staffPermission(
  c: Pick<StaffCommand, "operation" | "delegated">,
): PermissionKey {
  if (c.delegated) return "property.access.delegate";
  if (["invite", "resend", "cancel"].includes(c.operation))
    return "company.members.invite";
  if (["assign", "remove"].includes(c.operation))
    return "property.access.manage";
  return "company.members.manage";
}
export const dashboardQuery = z
  .object({
    companyId: uuid,
    view: z.enum(["executive", "property"]),
    propertyId: uuid.nullable().default(null),
  })
  .strict();
export const dashboardData = z.object({
  companyId: uuid,
  view: z.enum(["executive", "property"]),
  propertyId: uuid.nullable(),
  asOf: z.string(),
  activeBuildings: z.number().int().nonnegative(),
  activeUnits: z.number().int().nonnegative().nullable(),
  properties: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      units: z.number().int().nonnegative().nullable(),
    }),
  ),
  auditAvailable: z.literal(false),
});
export type DashboardQuery = z.infer<typeof dashboardQuery>;
export type DashboardData = z.infer<typeof dashboardData>;
