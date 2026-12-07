import { z } from "zod";
import { identifierKey, trimIdentifier } from "../validation/identifiers";
export { identifierKey } from "../validation/identifiers";

// Prototype-only validation. Pending address/type/area catalogs are not invented.
const label = z.string().trim().min(1, "Enter a label.");
export const buildingForm = z.object({
  name: label,
  location: z.string().trim(),
});
const identifier = z
  .string()
  .transform(trimIdentifier)
  .superRefine((value, ctx) => {
    try {
      identifierKey(value);
    } catch (error) {
      ctx.addIssue({ code: "custom", message: (error as Error).message });
    }
  });
export const blockForm = z.object({ name: identifier });
export const floorForm = z.object({ name: identifier, blockId: z.string() });
export const unitForm = z.object({ name: identifier, floorId: label });
export type Building = { id: string; name: string; location: string };
export type Block = { id: string; buildingId: string; name: string };
export type Floor = {
  id: string;
  buildingId: string;
  blockId: string;
  name: string;
};
export type Unit = {
  id: string;
  buildingId: string;
  floorId: string;
  name: string;
};
export type DemoData = {
  buildings: Building[];
  blocks: Block[];
  floors: Floor[];
  units: Unit[];
};
export type EntityKind = "building" | "block" | "floor" | "unit";
export type Draft = {
  name: string;
  location: string;
  blockId: string;
  floorId: string;
};
export interface BuildingRepository {
  snapshot(): DemoData;
  save(kind: EntityKind, buildingId: string, draft: Draft, id?: string): string;
  reset(): void;
}

function fixtures(): DemoData {
  return {
    buildings: [
      {
        id: "gulmohar",
        name: "Gulmohar Heights",
        location: "Gulshan-e-Iqbal, Karachi · Synthetic location",
      },
      {
        id: "margalla",
        name: "Margalla Courtyard",
        location: "G-11, Islamabad · Synthetic location",
      },
      {
        id: "canal",
        name: "Canal View Residences",
        location: "Johar Town, Lahore · Synthetic location",
      },
    ],
    blocks: [
      { id: "east", buildingId: "gulmohar", name: "East Tower" },
      { id: "west", buildingId: "gulmohar", name: "West Tower" },
    ],
    floors: [
      { id: "g-ground", buildingId: "gulmohar", blockId: "", name: "Ground" },
      { id: "g-east", buildingId: "gulmohar", blockId: "east", name: "1" },
      { id: "g-west", buildingId: "gulmohar", blockId: "west", name: "1" },
      { id: "m-ground", buildingId: "margalla", blockId: "", name: "Ground" },
    ],
    units: [
      { id: "g01", buildingId: "gulmohar", floorId: "g-ground", name: "G-01" },
      { id: "e101", buildingId: "gulmohar", floorId: "g-east", name: "E-101" },
      { id: "w101", buildingId: "gulmohar", floorId: "g-west", name: "W-101" },
      { id: "m01", buildingId: "margalla", floorId: "m-ground", name: "G-01" },
    ],
  };
}

/** Browser-instance memory only. Not persistence, authorization or production tenancy. */
export function createMockBuildingRepository(): BuildingRepository {
  let data = fixtures();
  return {
    snapshot: () => structuredClone(data),
    reset: () => {
      data = fixtures();
    },
    save(kind, buildingId, draft, id) {
      const existing =
        kind === "building"
          ? data.buildings
          : kind === "block"
            ? data.blocks
            : kind === "floor"
              ? data.floors
              : data.units;
      if (
        id &&
        !existing.some(
          (row) =>
            row.id === id &&
            ("buildingId" in row ? row.buildingId === buildingId : true),
        )
      )
        throw new Error("Demo record no longer exists.");
      if (
        kind !== "building" &&
        !data.buildings.some((row) => row.id === buildingId)
      )
        throw new Error("Select an existing demo building.");
      const schema =
        kind === "building"
          ? buildingForm
          : kind === "block"
            ? blockForm
            : kind === "floor"
              ? floorForm
              : unitForm;
      const parsed = schema.safeParse(draft);
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const name = parsed.data.name;
      const key = kind === "building" ? "" : identifierKey(name);
      if (
        kind === "floor" &&
        draft.blockId &&
        !data.blocks.some(
          (row) => row.id === draft.blockId && row.buildingId === buildingId,
        )
      )
        throw new Error("Choose a block in this building.");
      if (
        kind === "unit" &&
        !data.floors.some(
          (row) => row.id === draft.floorId && row.buildingId === buildingId,
        )
      )
        throw new Error(
          "Choose a floor in this building. Units require a floor.",
        );
      if (
        kind === "unit" &&
        data.units.some(
          (row) =>
            row.id !== id &&
            row.buildingId === buildingId &&
            identifierKey(row.name) === key,
        )
      )
        throw new Error(
          "This unit number already exists in this building, including other floors and blocks.",
        );
      if (
        kind === "block" &&
        data.blocks.some(
          (row) =>
            row.id !== id &&
            row.buildingId === buildingId &&
            identifierKey(row.name) === key,
        )
      )
        throw new Error("This block name already exists in this building.");
      if (
        kind === "floor" &&
        data.floors.some(
          (row) =>
            row.id !== id &&
            row.buildingId === buildingId &&
            row.blockId === draft.blockId &&
            identifierKey(row.name) === key,
        )
      )
        throw new Error(
          "This floor label already exists in the selected block or no-block group.",
        );
      const savedId = id ?? crypto.randomUUID();
      if (kind === "building")
        data.buildings = [
          ...data.buildings.filter((row) => row.id !== id),
          { id: savedId, name, location: draft.location.trim() },
        ];
      if (kind === "block")
        data.blocks = [
          ...data.blocks.filter((row) => row.id !== id),
          { id: savedId, buildingId, name },
        ];
      if (kind === "floor")
        data.floors = [
          ...data.floors.filter((row) => row.id !== id),
          { id: savedId, buildingId, name, blockId: draft.blockId },
        ];
      if (kind === "unit")
        data.units = [
          ...data.units.filter((row) => row.id !== id),
          { id: savedId, buildingId, name, floorId: draft.floorId },
        ];
      return savedId;
    },
  };
}
