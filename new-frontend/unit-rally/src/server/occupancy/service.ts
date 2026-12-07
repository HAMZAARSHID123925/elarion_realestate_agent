import {
  commandSchema,
  snapshotSchema,
  metrics,
  type OccupancyRepository,
  type OccupancyCommand,
} from "../../lib/occupancy/contracts";
import { z } from "zod";
/** Repository resolves current authority; selectors never constitute authorization. */
export function createOccupancyService(
  repository: OccupancyRepository,
  companyId: string,
) {
  z.uuid().parse(companyId);
  const service = {
    async snapshot(input: unknown) {
      const propertyId = z.uuid().parse(input),
        s = snapshotSchema.parse(await repository.snapshot(propertyId));
      if (
        s.people.some(
          (p) =>
            p.companyId !== companyId || !p.propertyIds.includes(propertyId),
        ) ||
        [...s.units, ...s.ownerships, ...s.households, ...s.movements].some(
          (r) => r.companyId !== companyId || r.propertyId !== propertyId,
        )
      )
        throw Error("Invalid scoped repository evidence");
      return s;
    },
    mutate: (input: unknown) => {
      const c = commandSchema.parse(input);
      if (c.companyId !== companyId) throw Error("Access denied.");
      return repository.mutate(c);
    },
  };
  return {
    ...service,
    async overview(propertyIds: unknown, date: string) {
      const ids = z.array(z.uuid()).min(1).max(1000).parse(propertyIds);
      const snapshots = await Promise.all(
        [...new Set(ids)].map((id) => service.snapshot(id)),
      );
      const combined = {
        ...snapshots[0]!,
        units: snapshots.flatMap((s) => s.units),
        households: snapshots.flatMap((s) => s.households),
        ownerships: snapshots.flatMap((s) => s.ownerships),
      };
      return metrics(combined, date);
    },
  };
}
export type { OccupancyCommand };
