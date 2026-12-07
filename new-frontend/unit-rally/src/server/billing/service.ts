import { z } from "zod";
import {
  commandSchema,
  metrics,
  type Repository,
  type Snapshot,
} from "../../lib/billing/contracts";
export function createBillingService(repo: Repository, companyId: string) {
  z.uuid().parse(companyId);
  return {
    async snapshot(propertyId: string): Promise<Snapshot> {
      z.uuid().parse(propertyId);
      const s = await repo.snapshot(propertyId);
      for (const rows of [
        s.units,
        s.rates,
        s.invoices,
        s.lines,
        s.payments,
        s.allocations,
        s.receipts,
        s.reversals,
      ])
        if (
          rows.some(
            (r) => r.companyId !== companyId || r.propertyId !== propertyId,
          )
        )
          throw Error("Invalid scoped repository evidence.");
      return s;
    },
    mutate(raw: unknown) {
      const c = commandSchema.parse(raw);
      if (c.companyId !== companyId) throw Error("Access denied.");
      return repo.mutate(c);
    },
    async summary(propertyId: string, period: string, date: string) {
      return metrics(await this.snapshot(propertyId), period, date);
    },
  };
}
