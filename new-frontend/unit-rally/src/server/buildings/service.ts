import {
  mutationSchema,
  querySchema,
  recordSchema,
  pageSchema,
  type BuildingRepository,
} from "../../lib/buildings/contracts";

/** Request validation is repeated at the DB boundary. A repository is a trusted
 * server dependency, never an HTTP-provided authority or browser data store. */
export function createBuildingService(repository: BuildingRepository) {
  return {
    async list(input: unknown) {
      const query = querySchema.parse(input);
      const page = pageSchema.parse(await repository.list(query));
      if (
        page.page !== query.page ||
        page.pageSize !== query.pageSize ||
        page.items.some(
          (r) =>
            r.companyId !== query.companyId ||
            r.kind !== query.kind ||
            (query.propertyId && r.propertyId !== query.propertyId) ||
            (query.id && r.id !== query.id),
        )
      )
        throw new Error("Invalid scoped repository evidence");
      return page;
    },
    async mutate(input: unknown) {
      const command = mutationSchema.parse(input);
      const record = recordSchema.parse(await repository.mutate(command));
      if (
        record.companyId !== command.companyId ||
        record.propertyId !== command.propertyId ||
        record.id !== command.id ||
        record.kind !== command.kind ||
        record.version !== command.expectedVersion + 1
      )
        throw new Error("Invalid mutation evidence; reconcile before retrying");
      return record;
    },
  };
}
