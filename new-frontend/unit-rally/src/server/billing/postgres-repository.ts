import { randomUUID } from "node:crypto";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import { createBillingRepository } from "../../lib/billing/repository";
import {
  commandSchema,
  type State,
  type Scope,
  type Operation,
  type Audit,
  type Repository,
} from "../../lib/billing/contracts";
import type { QueryClient } from "../../../scripts/lib/phase1-migration-package";
/** Inactive integration contract: provider must verify current signed DB identity,
 * approved Phase 3 operation/property grants, restricted role, READ COMMITTED
 * transaction and revocations before callback. Atomic audit/rollback is mandatory.
 * Never construct from HTTP fields or connect using owner/migration credentials. */
export interface BillingUnitOfWork {
  run<T>(
    principal: Principal,
    companyId: string,
    propertyId: string,
    operation: Operation,
    work: (tx: {
      client: QueryClient;
      scope: Scope;
      appendAudit: (event: Audit) => Promise<void>;
    }) => Promise<T>,
  ): Promise<T>;
}
type Row = Record<string, unknown>;
const base = { id: "id", companyId: "company_id", propertyId: "property_id" };
const maps = {
  rates: [
    "billing_rates",
    {
      ...base,
      code: "code",
      name: "name",
      unitId: "unit_id",
      amount: "amount_minor",
      start: "start_date",
      end: "end_date",
    },
  ],
  invoices: [
    "billing_invoices",
    {
      ...base,
      unitId: "unit_id",
      unitName: "unit_name",
      period: "billing_period",
      due: "due_date",
      state: "state",
      issuedAt: "issued_at",
      total: "total_minor",
    },
  ],
  lines: [
    "billing_invoice_lines",
    {
      ...base,
      invoiceId: "invoice_id",
      rateId: "rate_id",
      code: "code",
      description: "description",
      amount: "amount_minor",
    },
  ],
  payments: [
    "billing_payments",
    {
      ...base,
      invoiceId: "invoice_id",
      payer: "payer_snapshot",
      method: "method",
      reference: "reference",
      referenceKey: "reference_key",
      date: "received_date",
      amount: "amount_minor",
      state: "state",
      recordedBy: "recorded_by",
      verifiedBy: "verified_by",
      verification: "verification",
    },
  ],
  allocations: [
    "billing_allocations",
    {
      ...base,
      paymentId: "payment_id",
      invoiceId: "invoice_id",
      amount: "amount_minor",
    },
  ],
  receipts: [
    "billing_receipts",
    {
      ...base,
      paymentId: "payment_id",
      number: "receipt_number",
      details: "details",
      date: "receipt_date",
    },
  ],
  reversals: [
    "billing_reversals",
    {
      ...base,
      paymentId: "payment_id",
      actorId: "actor_id",
      date: "reversal_date",
      reason: "reason",
    },
  ],
} as const;
function trusted(
  scope: Scope,
  companyId: string,
  propertyId: string,
  op: Operation,
) {
  if (
    !scope.active ||
    scope.companyId !== companyId ||
    !scope.propertyIds.includes(propertyId) ||
    !scope.operations.includes(op)
  )
    throw Error("Access denied.");
}
async function load(
  client: QueryClient,
  scope: Scope,
  propertyId: string,
): Promise<State> {
  const rows: Record<string, unknown> = {
    revision: 0,
    audit: [],
    requests: [],
  };
  const v = [scope.companyId, propertyId];
  rows.units = (
    await client.query(
      `SELECT u.id,u.company_id AS "companyId",u.property_id AS "propertyId",u.unit_number AS name,(u.archived_at IS NULL AND f.archived_at IS NULL AND p.archived_at IS NULL AND (f.block_id IS NULL OR b.archived_at IS NULL)) active FROM public.units u JOIN public.properties p ON p.company_id=u.company_id AND p.id=u.property_id JOIN public.floors f ON f.company_id=u.company_id AND f.property_id=u.property_id AND f.id=u.floor_id LEFT JOIN public.blocks b ON b.company_id=f.company_id AND b.property_id=f.property_id AND b.id=f.block_id WHERE u.company_id=$1 AND u.property_id=$2 ORDER BY u.id`,
      v,
    )
  ).rows;
  for (const [key, [table, fields]] of Object.entries(maps)) {
    const select = Object.entries(fields)
      .map(
        ([field, col]) =>
          `${col}${/(date|period|issued_at|_minor)$/.test(col) ? "::text" : ""} AS "${field}"`,
      )
      .join(",");
    const values = (
      await client.query(
        `SELECT ${select} FROM public.${table} WHERE company_id=$1 AND property_id=$2 ORDER BY id`,
        v,
      )
    ).rows as Row[];
    if (key === "invoices")
      for (const row of values) row.period = String(row.period).slice(0, 7);
    rows[key] = values;
  }
  const versions = (
    await client.query(
      "SELECT revision FROM public.billing_workspaces WHERE company_id=$1 AND property_id=$2",
      v,
    )
  ).rows;
  if (versions.length > 1) throw Error("Ambiguous workspace evidence.");
  rows.revision = versions[0]?.revision ?? 0;
  rows.requests = (
    await client.query(
      'SELECT company_id AS "companyId",property_id AS "propertyId",request_id AS "requestId",fingerprint FROM public.billing_requests WHERE company_id=$1 AND property_id=$2',
      v,
    )
  ).rows;
  return rows as unknown as State;
}
export function createPreparedBillingRepository(
  uow: BillingUnitOfWork,
  principal: Principal,
  companyId: string,
): Repository {
  return {
    snapshot(propertyId) {
      assertPrincipal(principal);
      return uow.run(
        principal,
        companyId,
        propertyId,
        "read",
        async ({ client, scope }) => {
          trusted(scope, companyId, propertyId, "read");
          const repo = createBillingRepository(
            await load(client, scope, propertyId),
            () => scope,
          );
          return repo.snapshot(propertyId);
        },
      );
    },
    async mutate(raw) {
      assertPrincipal(principal);
      const c = commandSchema.parse(raw);
      if (c.companyId !== companyId) throw Error("Access denied.");
      await uow.run(
        principal,
        companyId,
        c.propertyId,
        c.operation,
        async ({ client, scope, appendAudit }) => {
          trusted(scope, companyId, c.propertyId, c.operation);
          await client.query(
            "INSERT INTO public.billing_workspaces(company_id,property_id,revision) VALUES($1,$2,0) ON CONFLICT DO NOTHING",
            [companyId, c.propertyId],
          );
          const locked = (
            await client.query(
              "SELECT revision FROM public.billing_workspaces WHERE company_id=$1 AND property_id=$2 FOR UPDATE",
              [companyId, c.propertyId],
            )
          ).rows;
          if (locked.length !== 1) throw Error("Missing workspace evidence.");
          const initial = await load(client, scope, c.propertyId);
          let event: Audit | undefined;
          const dates = (
            await client.query(
              `SELECT (current_timestamp AT TIME ZONE 'Asia/Karachi')::date::text AS today`,
            )
          ).rows;
          if (dates.length !== 1 || typeof dates[0]?.today !== "string")
            throw Error("Missing transaction date.");
          const repo = createBillingRepository(
            initial,
            () => scope,
            (e) => {
              event = e;
            },
            () => dates[0]!.today as string,
            randomUUID,
          );
          await repo.mutate(c);
          if (!event) return;
          const next = await repo.snapshot(c.propertyId);
          for (const [key, [table, fields]] of Object.entries(maps)) {
            const before = initial[
              key as keyof typeof maps
            ] as unknown as Row[];
            const after = next[key as keyof typeof maps] as unknown as Row[];
            for (const row of after) {
              const old = before.find((x) => x.id === row.id);
              if (!old) {
                const columns = Object.values(fields),
                  values = Object.keys(fields).map((k) =>
                    k === "period"
                      ? String(row[k]) + "-01"
                      : k === "details"
                        ? JSON.stringify(row[k])
                        : row[k],
                  );
                await client.query(
                  `INSERT INTO public.${table}(${columns.join(",")}) VALUES(${columns.map((_, i) => "$" + (i + 1)).join(",")})`,
                  values,
                );
              } else if (JSON.stringify(old) !== JSON.stringify(row)) {
                if (key === "rates")
                  await client.query(
                    "UPDATE public.billing_rates SET end_date=$4 WHERE company_id=$1 AND property_id=$2 AND id=$3",
                    [companyId, c.propertyId, row.id, row.end],
                  );
                else if (key === "invoices")
                  await client.query(
                    "UPDATE public.billing_invoices SET state=$4,issued_at=$5 WHERE company_id=$1 AND property_id=$2 AND id=$3",
                    [companyId, c.propertyId, row.id, row.state, row.issuedAt],
                  );
                else if (key === "payments")
                  await client.query(
                    "UPDATE public.billing_payments SET state=$4,verified_by=$5,verification=$6 WHERE company_id=$1 AND property_id=$2 AND id=$3",
                    [
                      companyId,
                      c.propertyId,
                      row.id,
                      row.state,
                      row.verifiedBy,
                      row.verification,
                    ],
                  );
                else throw Error("Unexpected immutable financial change.");
              }
            }
          }
          await appendAudit(event);
          await client.query(
            "INSERT INTO public.billing_requests(company_id,property_id,request_id,fingerprint) VALUES($1,$2,$3,$4)",
            [companyId, c.propertyId, c.requestId, JSON.stringify(c)],
          );
          const updated = (
            await client.query(
              "UPDATE public.billing_workspaces SET revision=revision+1 WHERE company_id=$1 AND property_id=$2 AND revision=$3 RETURNING revision",
              [companyId, c.propertyId, c.expectedRevision],
            )
          ).rows;
          if (updated.length !== 1) throw Error("Concurrent workspace change.");
        },
      );
    },
  };
}
