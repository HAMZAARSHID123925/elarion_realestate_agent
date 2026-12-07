import { sql } from "drizzle-orm";
import {
  pgTable,
  jsonb,
  uuid,
  text,
  date,
  bigint,
  integer,
  unique,
  foreignKey,
  primaryKey,
  check,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { companies, properties, units } from "./schema";
const cols = () => ({
  id: uuid("id").defaultRandom().primaryKey(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id),
  propertyId: uuid("property_id").notNull(),
});
const amount = (name = "amount_minor") =>
  bigint(name, { mode: "bigint" }).notNull();
const tenant = (
  t: { id: AnyPgColumn; companyId: AnyPgColumn; propertyId: AnyPgColumn },
  name: string,
) => [
  unique(name + "_tenant_id").on(t.companyId, t.propertyId, t.id),
  foreignKey({
    columns: [t.companyId, t.propertyId],
    foreignColumns: [properties.companyId, properties.id],
  }),
];
export const billingRates = pgTable(
  "billing_rates",
  {
    ...cols(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unitId: uuid("unit_id"),
    amount: amount(),
    start: date("start_date").notNull(),
    end: date("end_date"),
  },
  (t) => [
    ...tenant(t, "billing_rates"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.unitId],
      foreignColumns: [units.companyId, units.propertyId, units.id],
    }),
    check(
      "billing_rate_amount",
      sql`${t.amount}>0 AND ${t.amount}<=999999999999999`,
    ),
    check(
      "billing_rate_period",
      sql`isfinite(${t.start}) AND (${t.end} IS NULL OR (isfinite(${t.end}) AND ${t.end}>${t.start}))`,
    ),
    check("billing_rate_code", sql`${t.code} ~ '^[A-Z][A-Z0-9_-]{0,39}$'`),
  ],
);
export const billingInvoices = pgTable(
  "billing_invoices",
  {
    ...cols(),
    unitId: uuid("unit_id").notNull(),
    unitName: text("unit_name").notNull(),
    period: date("billing_period").notNull(),
    due: date("due_date").notNull(),
    state: text("state").notNull().default("draft"),
    issuedAt: date("issued_at"),
    total: amount("total_minor"),
  },
  (t) => [
    ...tenant(t, "billing_invoices"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.unitId],
      foreignColumns: [units.companyId, units.propertyId, units.id],
    }),
    unique("billing_invoice_natural").on(
      t.companyId,
      t.propertyId,
      t.unitId,
      t.period,
    ),
    check(
      "billing_invoice_state",
      sql`(${t.state}='draft' AND ${t.issuedAt} IS NULL) OR (${t.state}='issued' AND ${t.issuedAt} IS NOT NULL AND isfinite(${t.issuedAt}))`,
    ),
    check(
      "billing_invoice_total",
      sql`${t.total}>0 AND ${t.total}<=999999999999999`,
    ),
    check(
      "billing_invoice_dates",
      sql`isfinite(${t.period}) AND extract(day FROM ${t.period})=1 AND isfinite(${t.due}) AND ${t.due}>=${t.period}`,
    ),
    index("billing_invoice_due").on(t.companyId, t.propertyId, t.due),
  ],
);
export const billingLines = pgTable(
  "billing_invoice_lines",
  {
    ...cols(),
    invoiceId: uuid("invoice_id").notNull(),
    rateId: uuid("rate_id").notNull(),
    code: text("code").notNull(),
    description: text("description").notNull(),
    amount: amount(),
  },
  (t) => [
    ...tenant(t, "billing_lines"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.invoiceId],
      foreignColumns: [
        billingInvoices.companyId,
        billingInvoices.propertyId,
        billingInvoices.id,
      ],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.rateId],
      foreignColumns: [
        billingRates.companyId,
        billingRates.propertyId,
        billingRates.id,
      ],
    }),
    unique("billing_line_code").on(t.companyId, t.invoiceId, t.code),
    check(
      "billing_line_amount",
      sql`${t.amount}>0 AND ${t.amount}<=999999999999999`,
    ),
  ],
);
export const billingPayments = pgTable(
  "billing_payments",
  {
    ...cols(),
    invoiceId: uuid("invoice_id").notNull(),
    payer: text("payer_snapshot").notNull(),
    method: text("method").notNull(),
    reference: text("reference").notNull(),
    referenceKey: text("reference_key").notNull(),
    date: date("received_date").notNull(),
    amount: amount(),
    state: text("state").notNull().default("pending"),
    recordedBy: uuid("recorded_by").notNull(),
    verifiedBy: uuid("verified_by"),
    verification: text("verification"),
  },
  (t) => [
    ...tenant(t, "billing_payments"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.invoiceId],
      foreignColumns: [
        billingInvoices.companyId,
        billingInvoices.propertyId,
        billingInvoices.id,
      ],
    }),
    unique("billing_payment_reference").on(
      t.companyId,
      t.method,
      t.referenceKey,
    ),
    check(
      "billing_payment_amount",
      sql`${t.amount}>0 AND ${t.amount}<=999999999999999`,
    ),
    check(
      "billing_payment_method",
      sql`${t.method} IN ('cash','bank_transfer')`,
    ),
    check(
      "billing_payment_state",
      sql`(${t.state}='pending' AND ${t.verifiedBy} IS NULL AND ${t.verification} IS NULL) OR (${t.state} IN ('verified','posted') AND ${t.verifiedBy} IS NOT NULL AND ${t.verifiedBy}<>${t.recordedBy} AND length(${t.verification})>=3)`,
    ),
    check("billing_payment_date", sql`isfinite(${t.date})`),
    check(
      "billing_payment_ref_key",
      sql`${t.reference} ~ '^[A-Za-z0-9 ./_-]{1,100}$' AND ${t.referenceKey}=upper(regexp_replace(btrim(${t.reference}),' +',' ','g') COLLATE "C") AND length(${t.referenceKey})>0`,
    ),
  ],
);
export const billingAllocations = pgTable(
  "billing_allocations",
  {
    ...cols(),
    paymentId: uuid("payment_id").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    amount: amount(),
  },
  (t) => [
    ...tenant(t, "billing_allocations"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.paymentId],
      foreignColumns: [
        billingPayments.companyId,
        billingPayments.propertyId,
        billingPayments.id,
      ],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.invoiceId],
      foreignColumns: [
        billingInvoices.companyId,
        billingInvoices.propertyId,
        billingInvoices.id,
      ],
    }),
    unique("billing_allocation_once").on(t.companyId, t.paymentId, t.invoiceId),
    check(
      "billing_allocation_amount",
      sql`${t.amount}>0 AND ${t.amount}<=999999999999999`,
    ),
  ],
);
export const billingReceipts = pgTable(
  "billing_receipts",
  {
    ...cols(),
    paymentId: uuid("payment_id").notNull(),
    number: text("receipt_number").notNull(),
    details: jsonb("details").notNull(),
    date: date("receipt_date").notNull(),
  },
  (t) => [
    ...tenant(t, "billing_receipts"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.paymentId],
      foreignColumns: [
        billingPayments.companyId,
        billingPayments.propertyId,
        billingPayments.id,
      ],
    }),
    unique("billing_receipt_number").on(t.companyId, t.number),
    unique("billing_receipt_payment").on(t.companyId, t.paymentId),
    check("billing_receipt_date", sql`isfinite(${t.date})`),
  ],
);
export const billingReversals = pgTable(
  "billing_reversals",
  {
    ...cols(),
    paymentId: uuid("payment_id").notNull(),
    actorId: uuid("actor_id").notNull(),
    date: date("reversal_date").notNull(),
    reason: text("reason").notNull(),
  },
  (t) => [
    ...tenant(t, "billing_reversals"),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.paymentId],
      foreignColumns: [
        billingPayments.companyId,
        billingPayments.propertyId,
        billingPayments.id,
      ],
    }),
    unique("billing_reversal_once").on(t.companyId, t.paymentId),
    check(
      "billing_reversal_reason",
      sql`length(btrim(${t.reason}))>=3 AND isfinite(${t.date})`,
    ),
  ],
);
export const billingWorkspaces = pgTable(
  "billing_workspaces",
  {
    companyId: uuid("company_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.propertyId] }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check("billing_revision", sql`${t.revision}>=0`),
  ],
);
export const billingRequests = pgTable(
  "billing_requests",
  {
    companyId: uuid("company_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    requestId: uuid("request_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.requestId] }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
  ],
);
