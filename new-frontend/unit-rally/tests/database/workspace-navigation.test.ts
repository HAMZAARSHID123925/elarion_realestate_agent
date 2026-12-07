import test from "node:test";
import assert from "node:assert/strict";
import {
  workspaceNavigation,
  type WorkspaceAccess,
} from "../../src/lib/workspace-navigation";
const access: WorkspaceAccess = {
  companyId: "company",
  companyName: "Synthetic",
  scopes: [],
};
test("secure navigation defaults deny and never links demo or privileged audit", () => {
  assert.deepEqual(workspaceNavigation(access), [
    {
      href: "/secure/access?companyId=company",
      label: "Your authorized access",
    },
  ]);
  const links = workspaceNavigation({
    ...access,
    scopes: [
      { permission: "audit.read", propertyId: null, propertyName: null },
    ],
  });
  assert.equal(links.length, 1);
});
test("property-only navigation retains the exact scope and delegation mode", () => {
  const links = workspaceNavigation({
    ...access,
    scopes: ["property.read", "unit.read", "property.access.delegate"].map(
      (permission) => ({
        permission,
        propertyId: "property-a",
        propertyName: "Synthetic Tower",
      }),
    ),
  });
  assert.equal(links.length, 4);
  for (const link of links.slice(1))
    assert.match(link.href, /propertyId=property-a/);
  assert.match(links[3]!.href, /delegated=true/);
  assert.ok(
    !links.some((link) => link.href === "/secure/team?companyId=company"),
  );
});
test("company-level reads expose real service routes without inventing grants", () => {
  const links = workspaceNavigation({
    ...access,
    scopes: [
      "property.read",
      "unit.read",
      "company.members.read",
      "dashboard.executive.read",
    ].map((permission) => ({
      permission,
      propertyId: null,
      propertyName: null,
    })),
  });
  assert.equal(links.length, 5);
  assert.ok(links.every((link) => link.href.startsWith("/secure/")));
  assert.ok(!links.some((link) => link.href.includes("delegated=true")));
});
