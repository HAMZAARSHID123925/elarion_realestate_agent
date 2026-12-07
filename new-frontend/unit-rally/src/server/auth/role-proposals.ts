import type { PermissionKey } from "./permission-contract";
export const roleProposalStatus = "PROPOSED_NOT_APPROVED" as const;
/** Review fixtures ONLY. No seed or approval flag enables these in production. */
export const roleProposals = {
  companyAdministrator: {
    scope: "company",
    permissions: [
      "company.members.read",
      "company.members.invite",
      "company.members.manage",
      "company.roles.manage",
      "property.access.manage",
    ],
  },
  buildingSetupOperator: {
    scope: "company",
    permissions: [
      "property.read",
      "property.create",
      "property.update",
      "property.archive",
      "property.restore",
      "unit.read",
      "unit.create",
      "unit.update",
      "unit.archive",
      "unit.restore",
      "dashboard.executive.read",
    ],
  },
  propertyManager: {
    scope: "property",
    permissions: [
      "property.read",
      "property.update",
      "unit.read",
      "unit.create",
      "unit.update",
      "dashboard.property.read",
    ],
  },
  propertyReader: {
    scope: "property",
    permissions: ["property.read", "unit.read", "dashboard.property.read"],
  },
} as const satisfies Record<
  string,
  { scope: "company" | "property"; permissions: readonly PermissionKey[] }
>;
export const proposedDelegation = Object.freeze({
  status: "PROPOSED_NOT_APPROVED",
  targetRole: "propertyReader",
  ceiling: roleProposals.propertyReader.permissions,
  // property.access.delegate must be a separate, explicit same-building grant.
});
