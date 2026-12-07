/** Canonical catalog v1, ROLES_PERMISSIONS 4.1. Catalog entries grant NOTHING. */
export const permissionKeys = [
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
  "company.members.read",
  "company.members.invite",
  "company.members.manage",
  "company.roles.manage",
  "property.access.manage",
  "property.access.delegate",
  "dashboard.executive.read",
  "dashboard.property.read",
  "audit.read",
] as const;
export type PermissionKey = (typeof permissionKeys)[number];
const known = new Set<string>(permissionKeys);
export const isPermissionKey = (key: string): key is PermissionKey =>
  known.has(key);
export type DelegationEvidence = {
  actor: string;
  target: string;
  company: string;
  targetCompany: string;
  property: string;
  delegatedProperty: string;
  scope: "company" | "property";
  active: boolean;
  hasDelegationPermission: boolean;
  targetSuspended: boolean;
  role: string;
  allowedRoles: readonly string[];
  currentRolePermissions: readonly string[];
  ownPermissions: readonly string[];
  ceiling: readonly string[];
};
/** Offline specification oracle only. Never accepts HTTP evidence as authority. */
export function permitsDelegation(e: DelegationEvidence): boolean {
  const prohibited = (key: string) =>
    key.startsWith("company.") ||
    [
      "property.create",
      "property.access.manage",
      "property.access.delegate",
      "dashboard.executive.read",
      "audit.read",
    ].includes(key);
  return (
    e.actor !== e.target &&
    e.company === e.targetCompany &&
    e.scope === "property" &&
    e.property === e.delegatedProperty &&
    e.active &&
    e.hasDelegationPermission &&
    !e.targetSuspended &&
    e.allowedRoles.includes(e.role) &&
    e.currentRolePermissions.length > 0 &&
    e.currentRolePermissions.every(
      (key) =>
        isPermissionKey(key) &&
        !prohibited(key) &&
        e.ceiling.includes(key) &&
        e.ownPermissions.includes(key),
    )
  );
}
