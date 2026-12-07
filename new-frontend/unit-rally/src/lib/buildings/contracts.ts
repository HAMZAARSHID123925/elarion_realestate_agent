import { z } from "zod";
import { identifierKey, trimIdentifier } from "../validation/identifiers";
import type { PermissionKey } from "../../server/auth/permission-contract";

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
export const entityKind = z.enum(["building", "block", "floor", "unit"]);
export type EntityKind = z.infer<typeof entityKind>;
const identifier = z
  .string()
  .transform(trimIdentifier)
  .refine((s) => {
    try {
      return identifierKey(s).length > 0;
    } catch {
      return false;
    }
  }, "Enter a supported, nonempty identifier.");
export const fieldsSchema = z
  .object({
    name: z.string().trim().min(1).max(500),
    location: z.string().trim().max(2000).default(""),
    blockId: uuid.nullable().default(null),
    floorId: uuid.nullable().default(null),
    levelNumber: z
      .number()
      .int()
      .min(-2147483648)
      .max(2147483647)
      .nullable()
      .default(null),
    unitType: z.string().trim().max(500).nullable().default(null),
    area: z.number().finite().positive().nullable().default(null),
    areaUnit: z.string().trim().min(1).max(100).nullable().default(null),
  })
  .strict()
  .refine(
    (v) => (v.area === null) === (v.areaUnit === null),
    "Supply area and its unit together.",
  );
export const mutationSchema = z
  .object({
    companyId: uuid,
    propertyId: uuid,
    id: uuid,
    kind: entityKind,
    operation: z.enum(["create", "update", "archive", "restore"]),
    expectedVersion: z.number().int().nonnegative().max(2147483646),
    fields: fieldsSchema.optional(),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if ((v.operation === "create") !== (v.expectedVersion === 0))
      issue(
        "Create requires version zero; other operations require the current positive version.",
      );
    if (v.kind === "building" && v.id !== v.propertyId)
      issue("Building ID and property ID must agree.");
    if (["create", "update"].includes(v.operation)) {
      if (!v.fields) issue("Fields are required.");
      else {
        if (
          v.kind !== "building" &&
          !identifier.safeParse(v.fields.name).success
        )
          issue("Invalid identifier.");
        if (v.kind === "unit" && !v.fields.floorId)
          issue("A unit requires a floor.");
      }
    }
    if (v.operation === "archive" && !v.reason)
      issue("An archive reason is required.");
  });
export const querySchema = z
  .object({
    companyId: uuid,
    kind: entityKind,
    propertyId: uuid.nullable().default(null),
    id: uuid.nullable().default(null),
    search: z.string().trim().max(200).default(""),
    status: z.enum(["active", "archived", "all"]).default("active"),
    page: z.number().int().min(1).max(100000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine(
    (q) => q.kind === "building" || q.propertyId !== null,
    "Choose a building.",
  );
export const recordSchema = z.object({
  id: uuid,
  companyId: uuid,
  propertyId: uuid,
  kind: entityKind,
  version: z.number().int().positive(),
  archivedAt: z.string().nullable(),
  capabilities: z.array(z.enum(["update", "archive", "restore"])),
  fields: fieldsSchema,
});
export const pageSchema = z.object({
  items: z.array(recordSchema).max(50),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive().max(50),
  canCreate: z.boolean(),
});
export type BuildingRecord = z.infer<typeof recordSchema>;
export type BuildingMutation = z.infer<typeof mutationSchema>;
export type BuildingQuery = z.infer<typeof querySchema>;
export type BuildingPage = z.infer<typeof pageSchema>;
export type BuildingFields = z.infer<typeof fieldsSchema>;
export function operationPermission(
  kind: EntityKind,
  operation: BuildingMutation["operation"] | "read",
): PermissionKey {
  if (kind === "unit") return `unit.${operation}`;
  if (kind === "building" || operation === "read")
    return `property.${operation}`;
  // ROLES_PERMISSIONS 4.1: structural creation/edit uses property.update;
  // lifecycle actions keep their explicit archive/restore permission.
  return operation === "create" ? "property.update" : `property.${operation}`;
}
export interface BuildingRepository {
  list(query: BuildingQuery): Promise<BuildingPage>;
  mutate(command: BuildingMutation): Promise<BuildingRecord>;
}
export type BuildingResult<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      code: "unavailable" | "invalid" | "conflict" | "denied" | "uncertain";
      message: string;
    };
