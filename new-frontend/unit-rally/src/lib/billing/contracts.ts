import { z } from "zod";
import { dateOnly } from "../occupancy/contracts";
export const minor = z
  .string()
  .regex(
    /^(0|[1-9][0-9]{0,14})$/,
    "Enter an exact non-negative minor-unit amount.",
  );
export const positive = minor.refine(
  (v) => BigInt(v) > 0n,
  "Amount must be positive.",
);
export function parsePkr(value: string): string {
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(value))
    throw Error("Enter rupees with at most two decimal places; no separators.");
  const [a, b = ""] = value.split(".");
  return minor.parse((BigInt(a!) * 100n + BigInt(b.padEnd(2, "0"))).toString());
}
export const money = (v: string) =>
  `PKR ${new Intl.NumberFormat("en-PK").format(BigInt(v) / 100n)}.${(BigInt(v) % 100n).toString().padStart(2, "0")}`;
export const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .refine((v) => dateOnly.safeParse(v + "-01").success, "Invalid month.");
export function monthEnd(value: string) {
  month.parse(value);
  const [y, m] = value.split("-").map(Number);
  if (m === 12) {
    if (y === 9999) throw Error("Unsupported final calendar month.");
    return `${String(y! + 1).padStart(4, "0")}-01-01`;
  }
  return `${String(y).padStart(4, "0")}-${String(m! + 1).padStart(2, "0")}-01`;
}
export const refKey = (v: string) => {
  if (!/^[A-Za-z0-9 ./_-]{1,100}$/.test(v))
    throw Error("Reference must use ASCII letters, digits, spaces or ./_-");
  return v.trim().replace(/ +/g, " ").toUpperCase();
};
const scope = {
  companyId: z.uuid(),
  propertyId: z.uuid(),
  requestId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
};
export const commandSchema = z.discriminatedUnion("operation", [
  z
    .object({
      ...scope,
      operation: z.literal("configure-rate"),
      id: z.uuid(),
      code: z.string().regex(/^[A-Z][A-Z0-9_-]{0,39}$/),
      name: z.string().trim().min(1).max(120),
      unitId: z.uuid().nullable(),
      amount: positive,
      start: dateOnly,
      end: dateOnly.nullable(),
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("end-rate"),
      id: z.uuid(),
      end: dateOnly,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("generate"),
      period: month,
      due: dateOnly,
      unitIds: z
        .array(z.uuid())
        .min(1)
        .max(1000)
        .refine((v) => new Set(v).size === v.length, "Duplicate units."),
    })
    .strict(),
  z.object({ ...scope, operation: z.literal("issue"), id: z.uuid() }).strict(),
  z
    .object({
      ...scope,
      operation: z.literal("record-payment"),
      id: z.uuid(),
      invoiceId: z.uuid(),
      payer: z.string().trim().min(1).max(150),
      method: z.enum(["cash", "bank_transfer"]),
      reference: z.string().trim().min(1).max(100),
      date: dateOnly,
      amount: positive,
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("verify"),
      id: z.uuid(),
      evidence: z.string().trim().min(3).max(500),
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("post"),
      id: z.uuid(),
      allocations: z
        .array(z.object({ invoiceId: z.uuid(), amount: positive }).strict())
        .min(1)
        .max(1000),
    })
    .strict(),
  z
    .object({
      ...scope,
      operation: z.literal("reverse"),
      id: z.uuid(),
      reason: z.string().trim().min(3).max(500),
    })
    .strict(),
]);
export type Command = z.infer<typeof commandSchema>;
export type Operation = Command["operation"] | "read";
export type Scope = {
  companyId: string;
  actorId: string;
  active: boolean;
  propertyIds: string[];
  operations: Operation[];
};
export type Unit = {
  id: string;
  companyId: string;
  propertyId: string;
  name: string;
  active: boolean;
};
export type Rate = {
  id: string;
  companyId: string;
  propertyId: string;
  code: string;
  name: string;
  unitId: string | null;
  amount: string;
  start: string;
  end: string | null;
};
export type Invoice = {
  id: string;
  companyId: string;
  propertyId: string;
  unitId: string;
  unitName: string;
  period: string;
  due: string;
  state: "draft" | "issued";
  issuedAt: string | null;
  total: string;
};
export type Line = {
  id: string;
  companyId: string;
  propertyId: string;
  invoiceId: string;
  rateId: string;
  code: string;
  description: string;
  amount: string;
};
export type Payment = {
  id: string;
  companyId: string;
  propertyId: string;
  invoiceId: string;
  payer: string;
  method: "cash" | "bank_transfer";
  reference: string;
  referenceKey: string;
  date: string;
  amount: string;
  state: "pending" | "verified" | "posted";
  recordedBy: string;
  verifiedBy: string | null;
  verification: string | null;
};
export type Allocation = {
  id: string;
  companyId: string;
  propertyId: string;
  paymentId: string;
  invoiceId: string;
  amount: string;
};
export type ReceiptDetail = {
  invoiceId: string;
  unitName: string;
  period: string;
  total: string;
  allocated: string;
  balanceAfter: string;
};
export type Receipt = {
  id: string;
  companyId: string;
  propertyId: string;
  paymentId: string;
  number: string;
  date: string;
  details: ReceiptDetail[];
};
export type Reversal = {
  id: string;
  companyId: string;
  propertyId: string;
  paymentId: string;
  actorId: string;
  date: string;
  reason: string;
};
export type Audit = {
  companyId: string;
  propertyId: string;
  actorId: string;
  action: string;
  entityId: string;
  requestId: string;
  affectedInvoiceIds: string[];
  date: string;
};
export type Request = {
  companyId: string;
  propertyId: string;
  requestId: string;
  fingerprint: string;
};
export type State = {
  revision: number;
  units: Unit[];
  rates: Rate[];
  invoices: Invoice[];
  lines: Line[];
  payments: Payment[];
  allocations: Allocation[];
  receipts: Receipt[];
  reversals: Reversal[];
  audit: Audit[];
  requests: Request[];
};
export type Snapshot = Omit<State, "audit" | "requests">;
export interface Repository {
  snapshot(propertyId: string): Promise<Snapshot>;
  mutate(command: unknown): Promise<void>;
}
export function balance(s: Snapshot, id: string, asOf = "9999-12-31"): bigint {
  const inv = s.invoices.find((i) => i.id === id);
  if (!inv) throw Error("Invoice unavailable.");
  let paid = 0n;
  for (const a of s.allocations.filter((a) => a.invoiceId === id)) {
    const p = s.payments.find((p) => p.id === a.paymentId);
    if (
      p?.state === "posted" &&
      p.date <= asOf &&
      s.receipts.some((r) => r.paymentId === p.id && r.date <= asOf) &&
      !s.reversals.some((r) => r.paymentId === p.id && r.date <= asOf)
    )
      paid += BigInt(a.amount);
  }
  return BigInt(inv.total) - paid;
}
export function invoiceStatus(s: Snapshot, i: Invoice, asOf: string) {
  if (i.state === "draft") return "draft";
  if (i.issuedAt && i.issuedAt > asOf) return "not issued as of date";
  const left = balance(s, i.id, asOf);
  if (left === 0n) return "paid";
  if (i.due < asOf) return "overdue";
  return left < BigInt(i.total) ? "partially paid" : "issued";
}
export function metrics(s: Snapshot, period: string, asOf: string) {
  month.parse(period);
  dateOnly.parse(asOf);
  const invoices = s.invoices.filter(
    (i) => i.period === period && i.state === "issued" && i.issuedAt! <= asOf,
  );
  let billed = 0n,
    outstanding = 0n,
    overdue = 0n;
  for (const i of invoices) {
    billed += BigInt(i.total);
    const b = balance(s, i.id, asOf);
    outstanding += b;
    if (i.due < asOf) overdue += b;
  }
  return {
    billed: billed.toString(),
    collected: (billed - outstanding).toString(),
    outstanding: outstanding.toString(),
    overdue: overdue.toString(),
  };
}
