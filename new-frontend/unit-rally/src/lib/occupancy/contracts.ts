import { z } from "zod";

export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return (
      v.slice(0, 4) !== "0000" &&
      Number.isFinite(d.getTime()) &&
      d.toISOString().slice(0, 10) === v
    );
  }, "Enter a valid calendar date.");
const scope = {
  companyId: z.uuid(),
  propertyId: z.uuid(),
  requestId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
};
export const personFields = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.union([z.email(), z.literal("")]).default(""),
    phone: z.string().trim().max(40).default(""),
    resident: z.boolean(),
    owner: z.boolean(),
  })
  .strict()
  .refine(
    (v) => v.resident || v.owner,
    "Select a resident or owner relationship.",
  );
export const commandSchema = z.discriminatedUnion("operation", [
  z
    .object({
      ...scope,
      operation: z.literal("save-person"),
      id: z.uuid(),
      fields: personFields,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("archive-person"),
      id: z.uuid(),
      reason: z.string().trim().min(1).max(500),
    })
    .strict(),
  z
    .object({ ...scope, operation: z.literal("restore-person"), id: z.uuid() })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("assign-owner"),
      id: z.uuid(),
      unitId: z.uuid(),
      personId: z.uuid(),
      start: dateOnly,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("end-ownership"),
      id: z.uuid(),
      end: dateOnly,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("move-in"),
      id: z.uuid(),
      unitId: z.uuid(),
      personIds: z.array(z.uuid()).min(1).max(100),
      primaryPersonId: z.uuid(),
      start: dateOnly,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("move-out"),
      id: z.uuid(),
      end: dateOnly,
      reason: z.string().trim().min(1).max(500),
    })
    .strict(),
]);
export type OccupancyCommand = z.infer<typeof commandSchema>;
export type PersonFields = z.infer<typeof personFields>;
export type Person = PersonFields & {
  id: string;
  companyId: string;
  propertyIds: string[];
  archived: boolean;
};
export type ScopedUnit = {
  id: string;
  companyId: string;
  propertyId: string;
  name: string;
  building: string;
  active: boolean;
};
export type Period = {
  id: string;
  companyId: string;
  propertyId: string;
  unitId: string;
  start: string;
  end: string | null;
};
export type Ownership = Period & { personId: string };
export type Household = Period & {
  personIds: string[];
  primaryPersonId: string;
};
export type Movement = {
  id: string;
  companyId: string;
  propertyId: string;
  occupancyId: string;
  kind: "move-in" | "move-out";
  date: string;
};
export type LocalAudit = {
  requestId: string;
  companyId: string;
  propertyId: string;
  actor: string;
  action: string;
  entityId: string;
};
export type OccupancyState = {
  revision: number;
  people: Person[];
  units: ScopedUnit[];
  ownerships: Ownership[];
  households: Household[];
  movements: Movement[];
  audit: LocalAudit[];
};
export type OccupancySnapshot = Omit<OccupancyState, "audit">;
export type Operation =
  | "read"
  | "save-person"
  | "archive-person"
  | "restore-person"
  | "assign-owner"
  | "end-ownership"
  | "move-in"
  | "move-out";
/** Server-resolved capability, never an HTTP role/company claim. Live policy is not approved. */
export type OccupancyScope = {
  actor: string;
  companyId: string;
  propertyIds: readonly string[];
  operations: readonly Operation[];
  active: boolean;
};
export interface OccupancyRepository {
  snapshot(propertyId: string): Promise<OccupancySnapshot>;
  mutate(command: OccupancyCommand): Promise<void>;
}
const periodSchema = z.object({
  id: z.uuid(),
  companyId: z.uuid(),
  propertyId: z.uuid(),
  unitId: z.uuid(),
  start: dateOnly,
  end: dateOnly.nullable(),
});
export const snapshotSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    people: z.array(
      personFields.extend({
        id: z.uuid(),
        companyId: z.uuid(),
        propertyIds: z.array(z.uuid()),
        archived: z.boolean(),
      }),
    ),
    units: z.array(
      z.object({
        id: z.uuid(),
        companyId: z.uuid(),
        propertyId: z.uuid(),
        name: z.string(),
        building: z.string(),
        active: z.boolean(),
      }),
    ),
    ownerships: z.array(periodSchema.extend({ personId: z.uuid() })),
    households: z.array(
      periodSchema.extend({
        personIds: z.array(z.uuid()).min(1),
        primaryPersonId: z.uuid(),
      }),
    ),
    movements: z.array(
      z.object({
        id: z.uuid(),
        companyId: z.uuid(),
        propertyId: z.uuid(),
        occupancyId: z.uuid(),
        kind: z.enum(["move-in", "move-out"]),
        date: dateOnly,
      }),
    ),
  })
  .strict();
export function overlaps(a: Period, b: Period) {
  return (!b.end || a.start < b.end) && (!a.end || b.start < a.end);
}
export function activeOn(p: Period, date: string) {
  return p.start <= date && (!p.end || date < p.end);
}
export function metrics(s: OccupancySnapshot, date: string) {
  dateOnly.parse(date);
  const units = s.units.filter((u) => u.active),
    ids = new Set(units.map((u) => u.id));
  const households = s.households.filter(
    (h) => ids.has(h.unitId) && activeOn(h, date),
  );
  const occupied = new Set(households.map((h) => h.unitId)).size;
  return {
    units: units.length,
    occupied,
    vacant: units.length - occupied,
    residents: new Set(households.flatMap((h) => h.personIds)).size,
    owners: new Set(
      s.ownerships
        .filter((o) => ids.has(o.unitId) && activeOn(o, date))
        .map((o) => o.personId),
    ).size,
  };
}
