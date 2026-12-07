import { createMockBuildingRepository } from "./buildings";
import { identifierKey } from "../validation/identifiers";
import {
  mutationSchema,
  querySchema,
  type BuildingPage,
  type BuildingRecord,
  type BuildingResult,
} from "../buildings/contracts";
export const fixtureCompanyId = "30000000-0000-4000-8000-000000000001";
/** Browser-instance synthetic fixture for the REAL UI contract. No authority,
 * persistence, sessions, customer IDs, network or production fallback. */
export function createBuildingContractFixture() {
  const demo = createMockBuildingRepository().snapshot();
  const mapping = new Map(
    [...demo.buildings, ...demo.blocks, ...demo.floors, ...demo.units].map(
      (r, i) => [
        r.id,
        `30000000-0000-4000-8000-${String(i + 2).padStart(12, "0")}`,
      ],
    ),
  );
  const map = (s: string) => mapping.get(s)!;
  let rows: BuildingRecord[] = [
    ...demo.buildings.map((r) => ({
      id: map(r.id),
      propertyId: map(r.id),
      kind: "building" as const,
      fields: { name: r.name, location: r.location },
    })),
    ...demo.blocks.map((r) => ({
      id: map(r.id),
      propertyId: map(r.buildingId),
      kind: "block" as const,
      fields: { name: r.name },
    })),
    ...demo.floors.map((r) => ({
      id: map(r.id),
      propertyId: map(r.buildingId),
      kind: "floor" as const,
      fields: { name: r.name, blockId: r.blockId ? map(r.blockId) : null },
    })),
    ...demo.units.map((r) => ({
      id: map(r.id),
      propertyId: map(r.buildingId),
      kind: "unit" as const,
      fields: { name: r.name, floorId: map(r.floorId) },
    })),
  ].map((r) => ({
    ...r,
    companyId: fixtureCompanyId,
    version: 1,
    archivedAt: null,
    capabilities: ["update", "archive", "restore"],
    fields: {
      location: "",
      blockId: null,
      floorId: null,
      levelNumber: null,
      unitType: null,
      area: null,
      areaUnit: null,
      ...r.fields,
    },
  }));
  const fail = (message: string): BuildingResult<never> => ({
    ok: false,
    code: "conflict",
    message: `Demo-only: ${message}`,
  });
  return {
    async list(input: unknown): Promise<BuildingResult<BuildingPage>> {
      const q = querySchema.safeParse(input);
      if (!q.success || q.data.companyId !== fixtureCompanyId)
        return fail("invalid fixture scope");
      const v = q.data;
      const matches = rows
        .filter(
          (r) =>
            r.kind === v.kind &&
            (!v.propertyId || r.propertyId === v.propertyId) &&
            (!v.id || r.id === v.id) &&
            (v.status === "all" ||
              (v.status === "active") === (r.archivedAt === null)) &&
            r.fields.name.toLowerCase().includes(v.search.toLowerCase()),
        )
        .sort(
          (a, b) =>
            a.fields.name.localeCompare(b.fields.name) ||
            a.id.localeCompare(b.id),
        );
      return {
        ok: true,
        value: structuredClone({
          items: matches.slice((v.page - 1) * v.pageSize, v.page * v.pageSize),
          total: matches.length,
          page: v.page,
          pageSize: v.pageSize,
          canCreate: true,
        }),
      };
    },
    async mutate(input: unknown): Promise<BuildingResult<BuildingRecord>> {
      const parsed = mutationSchema.safeParse(input);
      if (!parsed.success || parsed.data.companyId !== fixtureCompanyId)
        return fail("review required fields");
      const c = parsed.data,
        old = rows.find(
          (r) =>
            r.id === c.id && r.kind === c.kind && r.propertyId === c.propertyId,
        );
      if (
        c.operation === "create"
          ? rows.some((r) => r.id === c.id)
          : !old || old.version !== c.expectedVersion
      )
        return fail("record changed; reload");
      if (old && (c.operation === "restore") === (old.archivedAt === null))
        return fail("record lifecycle changed");
      const fields =
        c.operation === "create" || c.operation === "update"
          ? c.fields!
          : old!.fields;
      const active = (kind: BuildingRecord["kind"], id: string | null) =>
        rows.some(
          (r) =>
            r.kind === kind &&
            r.id === id &&
            r.propertyId === c.propertyId &&
            r.archivedAt === null,
        );
      if (c.kind !== "building" && !active("building", c.propertyId))
        return fail("active building required");
      if (c.operation !== "archive") {
        if (
          c.kind === "floor" &&
          fields.blockId &&
          !active("block", fields.blockId)
        )
          return fail("active block required");
        if (c.kind === "unit" && !active("floor", fields.floorId))
          return fail("active floor required");
        if (
          c.kind !== "building" &&
          rows.some(
            (r) =>
              r.kind === c.kind &&
              r.propertyId === c.propertyId &&
              r.id !== c.id &&
              r.archivedAt === null &&
              (c.kind !== "floor" || r.fields.blockId === fields.blockId) &&
              identifierKey(r.fields.name) === identifierKey(fields.name),
          )
        )
          return fail("identifier already exists in this building");
      }
      if (
        c.operation === "archive" &&
        rows.some(
          (r) =>
            r.archivedAt === null &&
            r.id !== c.id &&
            r.propertyId === c.propertyId &&
            (c.kind === "building" ||
              (c.kind === "block" && r.fields.blockId === c.id) ||
              (c.kind === "floor" && r.fields.floorId === c.id)),
        )
      )
        return fail("archive active descendants first");
      const result: BuildingRecord = {
        id: c.id,
        companyId: c.companyId,
        propertyId: c.propertyId,
        kind: c.kind,
        fields,
        version: c.expectedVersion + 1,
        archivedAt: c.operation === "archive" ? new Date().toISOString() : null,
        capabilities: ["update", "archive", "restore"],
      };
      rows = [...rows.filter((r) => r.id !== c.id), structuredClone(result)];
      return { ok: true, value: structuredClone(result) };
    },
  };
}
