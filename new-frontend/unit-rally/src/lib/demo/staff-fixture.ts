import {
  createBuildingContractFixture,
  fixtureCompanyId,
} from "./building-contract-repository";
import {
  staffQuery,
  staffCommand,
  dashboardQuery,
  type StaffPage,
  type StaffReceipt,
  type DashboardData,
  type Result,
} from "../staff/contracts";
export const staffFixtureIds = {
  admin: "50000000-0000-4000-8000-000000000001",
  manager: "50000000-0000-4000-8000-000000000002",
  target: "50000000-0000-4000-8000-000000000003",
  role: "50000000-0000-4000-8000-000000000004",
};
export type FixturePersona = "admin" | "manager" | "restricted";
/** Synthetic UI transport only. These personas/defaults confer no real grants. */
export function createStaffFixture(persona: FixturePersona) {
  const buildingFixture = createBuildingContractFixture();
  const ids = staffFixtureIds;
  let version = 1;
  let members: StaffPage["members"] = [
    {
      id: ids.admin,
      displayName: "Synthetic Ayesha Khan",
      state: "active",
      version,
      grants: [],
    },
    {
      id: ids.manager,
      displayName: "Synthetic Bilal Ahmed",
      state: "active",
      version,
      grants: [],
    },
    {
      id: ids.target,
      displayName: "Synthetic Sana Malik",
      state: "active",
      version,
      grants: [],
    },
  ];
  const invitations: StaffPage["invitations"] = [];
  const fail = (message: string): Result<never> => ({
    ok: false,
    code: "denied",
    message: `Demo-only: ${message}`,
  });
  async function props() {
    const r = await buildingFixture.list({
      companyId: fixtureCompanyId,
      kind: "building",
      pageSize: 50,
    });
    return r.ok
      ? r.value.items.map((p) => ({ id: p.id, name: p.fields.name }))
      : [];
  }
  async function list(input: unknown): Promise<Result<StaffPage>> {
    const parsed = staffQuery.safeParse(input);
    if (!parsed.success || parsed.data.companyId !== fixtureCompanyId)
      return fail("invalid fixture scope");
    const q = parsed.data,
      all = await props(),
      assigned = all.find((p) => p.name === "Gulmohar Heights")!;
    if (
      persona === "restricted" ||
      (persona !== "admin" &&
        (q.mode !== "property" || q.propertyId !== assigned.id))
    )
      return fail("directory and other properties are unavailable");
    const selected = members.filter(
      (m) =>
        (q.mode === "company" ||
          (q.targetId === m.id &&
            m.id !== ids.manager &&
            m.state === "active")) &&
        (!q.targetId || m.id === q.targetId) &&
        m.displayName.toLowerCase().includes(q.search.toLowerCase()),
    );
    return {
      ok: true,
      value: structuredClone({
        companyId: fixtureCompanyId,
        mode: q.mode,
        propertyId: q.propertyId,
        members: selected
          .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
          .map((m) => ({
            ...m,
            grants: m.grants.filter(
              (g) => q.mode === "company" || g.propertyId === q.propertyId,
            ),
          })),
        total: selected.length,
        page: q.page,
        pageSize: q.pageSize,
        invitations: invitations.filter(
          (i) => q.mode === "company" || i.propertyId === q.propertyId,
        ),
        roles: q.propertyId
          ? [{ id: ids.role, name: "Synthetic property reader — fixture only" }]
          : [],
        properties: persona === "admin" ? all : [assigned],
        capabilities: {
          directory: persona === "admin",
          invite: true,
          assign: true,
          manage: persona === "admin",
        },
        auditAvailable: false,
      }),
    };
  }
  async function mutate(input: unknown): Promise<Result<StaffReceipt>> {
    const parsed = staffCommand.safeParse(input);
    if (!parsed.success || parsed.data.companyId !== fixtureCompanyId)
      return fail("review fields and dates");
    const c = parsed.data,
      all = await props(),
      assigned = all.find((p) => p.name === "Gulmohar Heights")!;
    if (
      persona === "restricted" ||
      (persona !== "admin" &&
        (!c.delegated ||
          c.propertyId !== assigned.id ||
          !["assign", "remove", "invite", "resend", "cancel"].includes(
            c.operation,
          )))
    )
      return fail("delegation does not cover this operation");
    const m = members.find((m) => m.id === c.membershipId);
    if (c.operation === "assign") {
      if (
        !m ||
        m.state !== "active" ||
        m.version !== c.expectedVersion ||
        (persona !== "admin" && m.id === ids.manager) ||
        c.roleId !== ids.role
      )
        return fail("stale, suspended, self or unapproved role assignment");
      if (
        m.grants.some(
          (g) =>
            g.propertyId === c.propertyId &&
            g.roleId === c.roleId &&
            g.state !== "revoked",
        )
      )
        return {
          ok: false,
          code: "conflict",
          message: "Demo-only: overlapping assignment exists.",
        };
      m.grants.push({
        id: c.requestId,
        roleId: ids.role,
        roleName: "Synthetic property reader — fixture only",
        propertyId: c.propertyId,
        propertyName: all.find((p) => p.id === c.propertyId)?.name ?? null,
        validFrom: c.validFrom!,
        validTo: c.validTo ?? null,
        state: "active",
      });
      m.version++;
    } else if (c.operation === "remove") {
      const owner = members.find((m) =>
        m.grants.some(
          (g) => g.id === c.grantId && g.propertyId === c.propertyId,
        ),
      );
      const g = owner?.grants.find((g) => g.id === c.grantId);
      if (!owner || !g || (persona !== "admin" && owner.id === ids.manager))
        return fail("grant unavailable");
      g.state = "revoked";
      owner.version++;
    } else if (["suspend", "resume", "revoke"].includes(c.operation)) {
      if (
        !m ||
        m.id === ids.admin ||
        m.version !== c.expectedVersion ||
        m.state === "revoked"
      )
        return fail("final administrator / recovery protection");
      m.state =
        c.operation === "suspend"
          ? "suspended"
          : c.operation === "resume"
            ? "active"
            : "revoked";
      m.version++;
    } else {
      const old = invitations.find((i) => i.id === c.invitationId);
      if (
        c.operation !== "invite" &&
        (!old || !["pending", "expired"].includes(old.state))
      )
        return fail("invitation already consumed, cancelled or superseded");
      if (c.operation === "cancel") old!.state = "cancelled";
      else {
        if (c.expiresAt && Date.parse(c.expiresAt) <= Date.now())
          return fail("expiry must be in the future");
        if (c.operation === "resend") old!.state = "superseded";
        invitations.unshift({
          id: c.requestId,
          recipient: old?.recipient ?? c.recipient!,
          roleName: "Synthetic property reader — fixture only",
          propertyId: c.propertyId,
          state: "pending",
          expiresAt: c.expiresAt!,
        });
      }
    }
    version++;
    members = structuredClone(members);
    return {
      ok: true,
      value: {
        companyId: fixtureCompanyId,
        requestId: c.requestId,
        id: ["assign", "invite", "resend"].includes(c.operation)
          ? c.requestId
          : (c.invitationId ?? c.grantId ?? c.membershipId ?? c.requestId),
        operation: c.operation,
      },
    };
  }
  async function overview(input: unknown): Promise<Result<DashboardData>> {
    const parsed = dashboardQuery.safeParse(input);
    if (!parsed.success || parsed.data.companyId !== fixtureCompanyId)
      return fail("invalid dashboard");
    const q = parsed.data,
      all = await props();
    if (persona !== "admin" && q.view !== "property")
      return fail("executive permission missing");
    const permitted =
      persona === "admin"
        ? all
        : all.filter(
            (p) =>
              p.name ===
              (persona === "manager"
                ? "Gulmohar Heights"
                : "Margalla Courtyard"),
          );
    const visible = permitted.filter(
      (p) => !q.propertyId || p.id === q.propertyId,
    );
    const properties = await Promise.all(
      visible.map(async (p) => {
        const r = await buildingFixture.list({
          companyId: fixtureCompanyId,
          kind: "unit",
          propertyId: p.id,
          pageSize: 50,
        });
        return { ...p, units: r.ok ? r.value.total : 0 };
      }),
    );
    return {
      ok: true,
      value: {
        companyId: fixtureCompanyId,
        view: q.view,
        propertyId: q.propertyId,
        asOf: new Date().toISOString(),
        activeBuildings: properties.length,
        activeUnits: properties.reduce((n, p) => n + p.units, 0),
        properties,
        auditAvailable: false,
      },
    };
  }
  return { list, mutate, overview };
}
