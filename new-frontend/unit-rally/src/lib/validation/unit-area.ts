import { z } from "zod";

/** Catalog and maximum size remain pending; only finite positive paired values. */
export const unitArea = z
  .object({
    area: z.number().finite().positive().nullable(),
    areaUnit: z.string().nullable(),
  })
  .refine(
    (value) => (value.area === null) === (value.areaUnit === null),
    "Area and area unit must be supplied together.",
  );
