/** Presentation only. Server actions and PostgreSQL recheck every operation. */
export type WorkspaceAccess = {
  companyId: string;
  companyName: string;
  scopes: {
    permission: string;
    propertyId: string | null;
    propertyName: string | null;
  }[];
};
export function workspaceNavigation(access: WorkspaceAccess) {
  const base = `companyId=${encodeURIComponent(access.companyId)}`;
  const links = [
    { href: `/secure/access?${base}`, label: "Your authorized access" },
  ];
  const company = (permission: string) =>
    access.scopes.some(
      (s) => s.permission === permission && s.propertyId === null,
    );
  if (company("dashboard.executive.read"))
    links.push({
      href: `/secure/dashboard?${base}&view=executive`,
      label: "Executive overview",
    });
  if (access.scopes.some((s) => s.permission === "dashboard.property.read"))
    links.push({
      href: `/secure/dashboard?${base}&view=property`,
      label: "Property overview",
    });
  for (const [permission, kind, label] of [
    ["property.read", "building", "Buildings"],
    ["unit.read", "unit", "Units"],
  ] as const) {
    if (company(permission))
      links.push({ href: `/secure/buildings?${base}&kind=${kind}`, label });
    else
      for (const scope of access.scopes.filter(
        (s) => s.permission === permission && s.propertyId !== null,
      ))
        links.push({
          href: `/secure/buildings?${base}&kind=${kind}&propertyId=${encodeURIComponent(scope.propertyId!)}`,
          label: `${label}: ${scope.propertyName ?? "Assigned property"}`,
        });
  }
  if (company("company.members.read"))
    links.push({
      href: `/secure/team?${base}`,
      label: "Staff and invitations",
    });
  for (const scope of access.scopes.filter(
    (s) => s.permission === "property.access.delegate" && s.propertyId !== null,
  ))
    links.push({
      href: `/secure/team?${base}&propertyId=${encodeURIComponent(scope.propertyId!)}&delegated=true`,
      label: `Delegated access: ${scope.propertyName ?? "Assigned property"}`,
    });
  return links;
}
