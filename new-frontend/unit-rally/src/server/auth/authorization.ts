import { isPermissionKey, type PermissionKey } from "./permission-contract";
export interface AuthoritySnapshot {
  subject: string;
  companyId: string;
  profileActive: boolean;
  companyActive: boolean;
  membership: {
    id: string;
    suspended: boolean;
    from: number;
    to: number | null;
    revoked: boolean;
  };
  grants: readonly {
    companyId: string;
    scope: "company" | "property";
    propertyId: string | null;
    from: number;
    to: number | null;
    revoked: boolean;
    permissions: readonly string[];
  }[];
}
/** Trusted repository evidence only. Never deserialize this from a request. */
export function permits(
  s: AuthoritySnapshot,
  subject: string,
  companyId: string,
  propertyId: string | null,
  permission: PermissionKey,
  now: number,
): boolean {
  const active = (from: number, to: number | null) =>
    Number.isFinite(from) &&
    from <= now &&
    (to === null || (Number.isFinite(to) && to > now && to > from));
  if (
    !isPermissionKey(permission) ||
    permission === "audit.read" ||
    !Number.isFinite(now) ||
    s.subject !== subject ||
    s.companyId !== companyId ||
    !s.profileActive ||
    !s.companyActive ||
    s.membership.suspended ||
    s.membership.revoked ||
    !active(s.membership.from, s.membership.to)
  )
    return false;
  const companyOnly =
    permission.startsWith("company.") ||
    [
      "property.create",
      "property.access.manage",
      "dashboard.executive.read",
      "audit.read",
    ].includes(permission);
  return s.grants.some(
    (g) =>
      g.companyId === companyId &&
      !g.revoked &&
      active(g.from, g.to) &&
      g.permissions.includes(permission) &&
      ((g.scope === "company" && g.propertyId === null) ||
        (!companyOnly &&
          propertyId !== null &&
          g.scope === "property" &&
          g.propertyId === propertyId)),
  );
}
