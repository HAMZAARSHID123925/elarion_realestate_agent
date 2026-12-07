"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Button,
  DemoDialog,
  EmptyState,
  controlClass,
} from "@/components/ui/demo-controls";
import { useBillingDemo } from "./provider";
import {
  commandSchema,
  parsePkr,
  money,
  metrics,
  balance,
  invoiceStatus,
  type Operation,
} from "@/lib/billing/contracts";
import { previewBills } from "@/lib/billing/repository";
import {
  billingDate,
  demoCompany,
  demoId,
  demoProperty,
} from "@/lib/demo/billing";
const card = "rounded-2xl border bg-surface p-5 shadow-sm";
const pages = [
  ["overview", "Overview"],
  ["bills", "Monthly bills"],
  ["generate", "Generate bills"],
  ["record", "Record payment"],
  ["dues", "Outstanding dues"],
  ["history", "Payment history"],
  ["charges", "Service charges"],
  ["dashboard", "Financial dashboard"],
];
type Dialog = {
  kind:
    | "rate"
    | "generate"
    | "issue"
    | "payment"
    | "verify"
    | "post"
    | "reverse"
    | "end-rate";
  id?: string;
};
export function BillingWorkspace(props: { view: string; id?: string }) {
  const m = useBillingDemo();
  return (
    <ScopedWorkspace
      key={`${m.role}:${m.propertyId}:${props.view}:${props.id ?? ""}`}
      {...props}
    />
  );
}
function ScopedWorkspace({ view, id }: { view: string; id?: string }) {
  const m = useBillingDemo(),
    s = m.snapshot,
    [period, setPeriod] = useState("2026-11"),
    [asOf, setAsOf] = useState(billingDate),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [paymentStatus, setPaymentStatus] = useState("all"),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<string[]>([]),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    void m.load(); /* Stable isolated local fixture. */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const open = (d: Dialog) => {
    m.clear();
    setError("");
    setSelected([]);
    setDialog(d);
  };
  const allowed = (op: Operation) => !!s && !m.pending && m.can(op);
  const base = () => ({
    companyId: demoCompany,
    propertyId: m.propertyId,
    requestId: crypto.randomUUID(),
    expectedRevision: s!.revision,
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialog || !s || m.pending) return;
    const form = new FormData(e.currentTarget),
      v = (k: string) => String(form.get(k) ?? "");
    let raw: unknown;
    try {
      switch (dialog.kind) {
        case "rate":
          raw = {
            ...base(),
            operation: "configure-rate",
            id: crypto.randomUUID(),
            code: v("code"),
            name: v("name"),
            unitId: v("unit") || null,
            amount: parsePkr(v("amount")),
            start: v("start"),
            end: v("end") || null,
          };
          break;
        case "end-rate":
          raw = {
            ...base(),
            operation: "end-rate",
            id: dialog.id,
            end: v("end"),
          };
          break;
        case "generate":
          raw = {
            ...base(),
            operation: "generate",
            period,
            due: v("due"),
            unitIds: form.getAll("units").map(String),
          };
          break;
        case "issue":
          raw = { ...base(), operation: "issue", id: dialog.id };
          break;
        case "payment":
          raw = {
            ...base(),
            operation: "record-payment",
            id: crypto.randomUUID(),
            invoiceId: v("invoice"),
            payer: v("payer"),
            method: v("method"),
            reference: v("reference"),
            date: v("date"),
            amount: parsePkr(v("amount")),
          };
          break;
        case "verify":
          raw = {
            ...base(),
            operation: "verify",
            id: dialog.id,
            evidence: v("evidence"),
          };
          break;
        case "post":
          raw = {
            ...base(),
            operation: "post",
            id: dialog.id,
            allocations: s.invoices
              .filter((i) => i.state === "issued")
              .map((i) => ({
                invoiceId: i.id,
                amount: parsePkr(v("allocation:" + i.id) || "0"),
              }))
              .filter((x) => BigInt(x.amount) > 0n),
          };
          break;
        case "reverse":
          raw = {
            ...base(),
            operation: "reverse",
            id: dialog.id,
            reason: v("reason"),
          };
          break;
      }
      const parsed = commandSchema.safeParse(raw);
      if (!parsed.success)
        throw Error(parsed.error.issues[0]?.message ?? "Check fields.");
      if (await m.mutate(parsed.data)) setDialog(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check fields.");
    }
  }
  const invoice = s?.invoices.find((i) => i.id === id),
    receipt = s?.receipts.find((r) => r.id === id),
    payment = s?.payments.find(
      (p) => p.id === (dialog?.id ?? receipt?.paymentId),
    );
  const invoices = (s?.invoices ?? [])
    .filter(
      (i) =>
        (view === "unit" ? i.unitId === id : i.period === period) &&
        i.unitName.toLowerCase().includes(query.toLowerCase()) &&
        (status === "all" || invoiceStatus(s!, i, asOf) === status),
    )
    .sort(
      (a, b) =>
        a.unitName.localeCompare(b.unitName) ||
        a.period.localeCompare(b.period),
    );
  const paymentRows = (s?.payments ?? [])
    .filter(
      (p) =>
        (p.reference + " " + p.payer)
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (paymentStatus === "all" ||
          (paymentStatus === "reversed"
            ? s!.reversals.some((r) => r.paymentId === p.id)
            : p.state === paymentStatus &&
              !s!.reversals.some((r) => r.paymentId === p.id))),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  let preview: ReturnType<typeof previewBills> = [],
    previewError = "";
  try {
    if (s && selected.length) preview = previewBills(s, selected, period);
  } catch (e) {
    previewError = e instanceof Error ? e.message : "Preview unavailable.";
  }
  const label =
    view === "bill"
      ? "Bill details"
      : view === "receipt"
        ? "Receipt detail"
        : view === "unit"
          ? "Unit statement"
          : (pages.find((p) => p[0] === view)?.[1] ?? "Billing overview");
  return (
    <div className="space-y-6 p-5 sm:p-8">
      <div
        role="note"
        className="rounded-xl border border-primary bg-primary/15 p-4 text-sm"
      >
        <strong>PHASE 3 SYNTHETIC DEMO ONLY</strong> · Memory resets on refresh.
        No Neon, real money, legal invoices or external delivery. Unit accounts
        do not determine owner/resident liability.
      </div>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Finance workspace · synthetic
          </p>
          <h1 className="mt-2 text-3xl font-semibold">{label}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Explicit charges, verified postings and traceable history.
          </p>
        </div>
        <Button
          disabled={!allowed("configure-rate")}
          onClick={() => open({ kind: "rate" })}
        >
          Configure charge
        </Button>
      </header>
      <nav aria-label="Billing sections" className="flex flex-wrap gap-2">
        {pages.map(([path, title]) => (
          <Link
            key={path}
            href={"/billing-demo/" + path}
            aria-current={view === path ? "page" : undefined}
            className={`rounded-full border px-4 py-2 text-sm ${view === path ? "bg-foreground text-surface" : "bg-surface"}`}
          >
            {title}
          </Link>
        ))}
      </nav>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-sm">
          Property context
          <select
            aria-label="Billing property"
            className={controlClass}
            value={m.propertyId}
            onChange={(e) => m.changeProperty(e.target.value)}
          >
            <option value={demoProperty}>Gulmohar Heights · Karachi</option>
            {m.role !== "manager" && (
              <option value={demoId(3)}>Margalla Residences · Islamabad</option>
            )}
          </select>
        </label>
        <label className="text-sm">
          Synthetic actor
          <select
            aria-label="Billing actor"
            className={controlClass}
            value={m.role}
            onChange={(e) => m.changeRole(e.target.value)}
          >
            {[
              ["preparer", "Demo preparer"],
              ["verifier", "Demo reviewer"],
              ["manager", "Assigned-property fixture"],
              ["read-only", "Read-only fixture"],
              ["revoked", "Revoked fixture"],
            ].map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Billing month
          <input
            aria-label="Billing month"
            type="month"
            className={controlClass}
            value={period}
            onChange={(e) => {
              if (
                /^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value) &&
                !e.target.value.startsWith("0000")
              ) {
                setPeriod(e.target.value);
                setPage(1);
              }
            }}
          />
        </label>
        <label className="text-sm">
          Statement as of
          <input
            aria-label="Statement date"
            type="date"
            className={controlClass}
            value={asOf}
            onChange={(e) => {
              if (
                /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) &&
                !e.target.value.startsWith("0000")
              )
                setAsOf(e.target.value);
            }}
          />
        </label>
      </div>
      {m.pending && <p role="status">Loading billing workspace…</p>}
      {m.error && (
        <div
          role="alert"
          className="rounded-lg border border-danger p-4 text-danger"
        >
          {m.error} <Button onClick={() => void m.load()}>Reload demo</Button>
        </div>
      )}
      {m.notice && (
        <p role="status" className="text-sm text-success">
          {m.notice}
        </p>
      )}
      {s && view === "generate" && (
        <section className={card}>
          <h2 className="text-xl font-semibold">
            Review the monthly draft cycle
          </h2>
          <p className="my-3 text-sm">
            Select active units and inspect exact line snapshots before
            generating. Existing unit/month invoices remain unchanged. Issuance
            is a separate confirmation.
          </p>
          <Button
            disabled={!allowed("generate")}
            onClick={() => open({ kind: "generate" })}
          >
            Preview draft cycle
          </Button>
        </section>
      )}
      {s && view === "record" && (
        <section className={card}>
          <h2 className="text-xl font-semibold">
            Capture evidence, then verify separately
          </h2>
          <p className="my-3 text-sm">
            An issued bill is required. No balance changes at the evidence
            stage.
          </p>
          <Button
            disabled={
              !allowed("record-payment") ||
              !s.invoices.some((i) => i.state === "issued")
            }
            onClick={() => open({ kind: "payment" })}
          >
            Record pending payment
          </Button>
        </section>
      )}
      {s && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Object.entries(
              metrics(
                view === "unit"
                  ? {
                      ...s,
                      invoices: s.invoices.filter((i) => i.unitId === id),
                    }
                  : s,
                period,
                asOf,
              ),
            ).map(([key, value]) => (
              <article key={key} className={card}>
                <p className="text-sm capitalize text-muted-foreground">
                  {key}
                </p>
                <p className="mt-3 break-words text-2xl font-semibold tabular-nums">
                  {money(value)}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  Issued {period} cohort · as of {asOf}
                </p>
              </article>
            ))}
          </div>
          {view === "charges" ? (
            <section className={card}>
              <h2 className="text-xl font-semibold">
                Effective-dated service charges
              </h2>
              <p className="my-3 text-sm">
                Fixed monthly amounts only. Unit-specific codes are explicit
                additions, not implicit overrides. Partial-month proration is
                blocked.
              </p>
              {!s.rates.length && (
                <EmptyState title="No charges configured">
                  Configure an illustrative fixed monthly charge before
                  generating drafts.
                </EmptyState>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                {s.rates.map((r) => (
                  <article key={r.id} className="rounded-xl border p-4">
                    <h3 className="font-semibold">
                      {r.name} · {r.code}
                    </h3>
                    <p className="mt-2">{money(r.amount)} / month</p>
                    <p className="my-2 text-sm">
                      {r.unitId
                        ? s.units.find((u) => u.id === r.unitId)?.name
                        : "All active units in selected building"}{" "}
                      · {r.start} → {r.end ?? "Open"}
                    </p>
                    {!r.end && (
                      <Button
                        disabled={!allowed("end-rate")}
                        onClick={() => open({ kind: "end-rate", id: r.id })}
                      >
                        End future applicability
                      </Button>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ) : view === "receipt" ? (
            receipt && payment ? (
              <article className={card + " billing-print-receipt"}>
                <p className="text-xs font-semibold uppercase">
                  Synthetic UnitRally · DEMO ONLY · NOT VALID FOR PAYMENT
                </p>
                <h2 className="mt-3 break-all text-xl font-semibold">
                  {receipt.number}
                </h2>
                <p className="my-3">
                  {s.reversals.some((r) => r.paymentId === payment.id)
                    ? "VOID — posting reversed; original retained"
                    : "Posted verified demo receipt"}
                </p>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt>Posting date</dt>
                    <dd>{receipt.date}</dd>
                  </div>
                  <div>
                    <dt>Received date</dt>
                    <dd>{payment.date}</dd>
                  </div>
                  <div>
                    <dt>Synthetic payer record</dt>
                    <dd>{payment.payer}</dd>
                  </div>
                  <div>
                    <dt>Method / reference</dt>
                    <dd className="break-all">
                      {payment.method} · {payment.reference}
                    </dd>
                  </div>
                </dl>
                <p className="my-5 text-3xl font-semibold">
                  {money(payment.amount)}
                </p>
                {receipt.details.map((detail) => (
                  <div
                    className="my-2 rounded-lg border p-3"
                    key={detail.invoiceId}
                  >
                    <Link
                      className="underline"
                      href={"/billing-demo/bill/" + detail.invoiceId}
                    >
                      Unit {detail.unitName} · {detail.period}
                    </Link>
                    <p>
                      Allocated {money(detail.allocated)} · Balance after this
                      posting {money(detail.balanceAfter)}
                    </p>
                    <p className="billing-no-print text-xs text-muted-foreground">
                      Current balance{" "}
                      {money(balance(s, detail.invoiceId).toString())} (live
                      demo view, excluded from print)
                    </p>
                  </div>
                ))}
                <p className="my-4 text-xs">
                  Partial/full describes current allocations, not a legal
                  discharge or bank settlement. Numbering and liability await
                  founder policy.
                </p>
                <div className="billing-no-print flex flex-wrap gap-2">
                  <Button onClick={() => window.print()}>
                    Print demo receipt
                  </Button>
                  {!s.reversals.some((r) => r.paymentId === payment.id) && (
                    <Button
                      disabled={!allowed("reverse")}
                      variant="danger"
                      onClick={() => open({ kind: "reverse", id: payment.id })}
                    >
                      Reverse posting
                    </Button>
                  )}
                </div>
              </article>
            ) : (
              <EmptyState title="Receipt unavailable">
                No authorized fixture matches this reference.
              </EmptyState>
            )
          ) : view === "bill" ? (
            invoice ? (
              <section className={card}>
                <h2 className="text-xl font-semibold">
                  Unit {invoice.unitName} · {invoice.period}
                </h2>
                <p className="my-2 break-all text-xs">
                  DEMO invoice {invoice.id}
                </p>
                <p>
                  Due {invoice.due} · {invoiceStatus(s, invoice, asOf)}
                </p>
                <div className="my-5 space-y-2">
                  {s.lines
                    .filter((l) => l.invoiceId === invoice.id)
                    .map((l) => (
                      <div
                        key={l.id}
                        className="flex flex-wrap justify-between gap-3 border-b py-3"
                      >
                        <span>
                          {l.description} · {l.code}
                        </span>
                        <strong>{money(l.amount)}</strong>
                      </div>
                    ))}
                </div>
                <p>
                  Total {money(invoice.total)} · Remaining{" "}
                  {money(balance(s, invoice.id, asOf).toString())}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {invoice.state === "draft" ? (
                    <Button
                      disabled={!allowed("issue")}
                      onClick={() => open({ kind: "issue", id: invoice.id })}
                    >
                      Issue demo bill
                    </Button>
                  ) : (
                    <Button
                      disabled={!allowed("record-payment")}
                      onClick={() => open({ kind: "payment", id: invoice.id })}
                    >
                      Record payment evidence
                    </Button>
                  )}
                  <Link
                    className="px-3 py-2 underline"
                    href={"/billing-demo/unit/" + invoice.unitId}
                  >
                    Unit statement
                  </Link>
                </div>
                <h3 className="mt-6 font-semibold">Posted allocations</h3>
                {s.allocations
                  .filter((a) => a.invoiceId === invoice.id)
                  .map((a) => (
                    <p className="my-2 text-sm" key={a.id}>
                      {money(a.amount)} ·{" "}
                      {s.reversals.some((r) => r.paymentId === a.paymentId)
                        ? "Reversed, not collected"
                        : "Posted verified"}{" "}
                      <Link
                        href={
                          "/billing-demo/receipt/" +
                          s.receipts.find((r) => r.paymentId === a.paymentId)
                            ?.id
                        }
                        className="underline"
                      >
                        Receipt
                      </Link>
                    </p>
                  ))}
                <p className="mt-6 text-xs text-muted-foreground">
                  Issued totals and lines are immutable. Taxes, penalties,
                  refunds, write-offs and backdated corrections are unavailable
                  pending policy.
                </p>
              </section>
            ) : (
              <EmptyState title="Bill unavailable">
                No authorized fixture matches this reference.
              </EmptyState>
            )
          ) : view === "history" || view === "record" ? (
            <section className={card}>
              <h2 className="text-xl font-semibold">
                Payment evidence and posting history
              </h2>
              <p className="my-3 text-sm">
                Switch to Demo reviewer to verify and post. The recorder cannot
                verify/post their own payment. Pending evidence never reduces
                dues.
              </p>
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Search payments
                  <input
                    aria-label="Search payments"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    className={controlClass}
                  />
                </label>
                <label className="text-sm">
                  Payment status
                  <select
                    aria-label="Payment status"
                    value={paymentStatus}
                    onChange={(e) => {
                      setPaymentStatus(e.target.value);
                      setPage(1);
                    }}
                    className={controlClass}
                  >
                    {["all", "pending", "verified", "posted", "reversed"].map(
                      (v) => (
                        <option key={v}>{v}</option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              {!paymentRows.length && (
                <EmptyState title="No payment evidence">
                  Issue a bill first, then record synthetic cash/bank evidence.
                </EmptyState>
              )}
              <div className="grid gap-4 lg:grid-cols-2">
                {paymentRows.slice((page - 1) * 6, page * 6).map((p) => (
                  <article className="rounded-xl border p-4" key={p.id}>
                    <h3 className="break-all font-semibold">{p.reference}</h3>
                    <p className="mt-2">
                      {money(p.amount)} · {p.method}
                    </p>
                    <p className="my-2 text-sm">
                      {p.date} ·{" "}
                      {s.reversals.some((r) => r.paymentId === p.id)
                        ? "Reversed posting"
                        : p.state}{" "}
                      · {p.payer}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {p.state === "pending" && (
                        <Button
                          disabled={!allowed("verify")}
                          onClick={() => open({ kind: "verify", id: p.id })}
                        >
                          Verify evidence
                        </Button>
                      )}
                      {p.state === "verified" && (
                        <Button
                          disabled={!allowed("post")}
                          onClick={() => open({ kind: "post", id: p.id })}
                        >
                          Allocate and post
                        </Button>
                      )}
                      {s.receipts
                        .filter((r) => r.paymentId === p.id)
                        .map((r) => (
                          <Link
                            key={r.id}
                            href={"/billing-demo/receipt/" + r.id}
                            className="px-3 py-2 underline"
                          >
                            View receipt
                          </Link>
                        ))}
                    </div>
                    {s.reversals
                      .filter((r) => r.paymentId === p.id)
                      .map((r) => (
                        <p className="mt-3 text-sm" key={r.id}>
                          Reversal {r.date}: {r.reason}. This is not a refund.
                        </p>
                      ))}
                  </article>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 text-sm">
                <p>
                  {paymentRows.length} payment records · Page {page}
                </p>
                <div className="flex gap-2">
                  <Button
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={page * 6 >= paymentRows.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </section>
          ) : view === "dues" ? (
            <section className={card}>
              <h2 className="text-xl font-semibold">
                Outstanding by unit · all issued periods
              </h2>
              {s.units.map((u) => {
                const bills = s.invoices.filter(
                  (i) =>
                    i.unitId === u.id &&
                    i.state === "issued" &&
                    i.issuedAt! <= asOf,
                );
                const total = bills.reduce(
                    (v, i) => v + balance(s, i.id, asOf),
                    0n,
                  ),
                  late = bills
                    .filter((i) => i.due < asOf)
                    .reduce((v, i) => v + balance(s, i.id, asOf), 0n);
                return (
                  <article
                    key={u.id}
                    className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
                  >
                    <Link
                      className="font-semibold underline"
                      href={"/billing-demo/unit/" + u.id}
                    >
                      Unit {u.name}
                    </Link>
                    <p>
                      Outstanding {money(total.toString())} · Overdue{" "}
                      {money(late.toString())}
                    </p>
                  </article>
                );
              })}
            </section>
          ) : (
            <section className={card}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">
                  {view === "unit" ? "Unit billing history" : "Monthly bills"}
                </h2>
                <Link
                  href="/billing-demo/generate"
                  className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"
                >
                  Preview generation
                </Link>
              </div>
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Search units
                  <input
                    aria-label="Search bills"
                    className={controlClass}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label className="text-sm">
                  Status
                  <select
                    aria-label="Bill status"
                    className={controlClass}
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  >
                    {[
                      "all",
                      "draft",
                      "issued",
                      "partially paid",
                      "paid",
                      "overdue",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              </div>
              {!invoices.length ? (
                <EmptyState title="No matching bills">
                  Configure charges, select units and generate a draft cycle.
                  Search and filters may also hide records.
                </EmptyState>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  {invoices.slice((page - 1) * 6, page * 6).map((i) => (
                    <article key={i.id} className="rounded-xl border p-4">
                      <Link
                        className="font-semibold underline"
                        href={"/billing-demo/bill/" + i.id}
                      >
                        Unit {i.unitName} · {i.period}
                      </Link>
                      <p className="my-2 text-sm">
                        {invoiceStatus(s, i, asOf)} · Due {i.due}
                      </p>
                      <p className="text-sm">
                        Billed {money(i.total)} · Balance{" "}
                        {money(balance(s, i.id, asOf).toString())}
                      </p>
                      {i.state === "draft" && (
                        <Button
                          className="mt-3"
                          disabled={!allowed("issue")}
                          onClick={() => open({ kind: "issue", id: i.id })}
                        >
                          Issue demo bill
                        </Button>
                      )}
                    </article>
                  ))}
                </div>
              )}
              <div className="mt-4 flex items-center justify-between gap-2 text-sm">
                <p>
                  {invoices.length} records · Page {page}
                </p>
                <div className="flex gap-2">
                  <Button
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={page * 6 >= invoices.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </section>
          )}
          {view === "unit" && (
            <section className={card}>
              <h2 className="text-xl font-semibold">Unit payment chronology</h2>
              {s.allocations
                .filter((a) =>
                  s.invoices.some(
                    (i) => i.id === a.invoiceId && i.unitId === id,
                  ),
                )
                .map((a) => {
                  const r = s.receipts.find((r) => r.paymentId === a.paymentId);
                  return (
                    <article
                      className="mt-3 rounded-lg border p-3 text-sm"
                      key={a.id}
                    >
                      <p>
                        {r?.date} · Posted allocation {money(a.amount)}
                      </p>
                      {s.reversals
                        .filter((r) => r.paymentId === a.paymentId)
                        .map((r) => (
                          <p key={r.id}>
                            Reversed {r.date}: {r.reason}
                          </p>
                        ))}
                      <Link
                        className="underline"
                        href={"/billing-demo/receipt/" + r?.id}
                      >
                        Original demo receipt
                      </Link>
                    </article>
                  );
                })}
            </section>
          )}
          {(view === "dashboard" || view === "overview") && (
            <section className={card}>
              <h2 className="text-xl font-semibold">
                Posted collection history
              </h2>
              <p className="my-3 text-sm">
                Selected property. Recognition uses posting date; reversals are
                shown separately and never represent refunds.
              </p>
              {!s.receipts.length ? (
                <EmptyState title="No posted collections">
                  Pending/verified evidence is not yet posted collection.
                </EmptyState>
              ) : (
                Array.from(
                  new Set([
                    ...s.receipts.map((r) => r.date.slice(0, 7)),
                    ...s.reversals.map((r) => r.date.slice(0, 7)),
                  ]),
                )
                  .sort()
                  .map((month) => {
                    const posted = s.receipts
                      .filter((r) => r.date.startsWith(month))
                      .reduce(
                        (v, r) =>
                          v +
                          BigInt(
                            s.payments.find((p) => p.id === r.paymentId)!
                              .amount,
                          ),
                        0n,
                      );
                    const reversed = s.reversals
                      .filter((r) => r.date.startsWith(month))
                      .reduce(
                        (v, r) =>
                          v +
                          BigInt(
                            s.payments.find((p) => p.id === r.paymentId)!
                              .amount,
                          ),
                        0n,
                      );
                    return (
                      <p className="my-2 rounded-lg border p-3" key={month}>
                        {month} · Posted {money(posted.toString())} · Reversals{" "}
                        {money(reversed.toString())}
                      </p>
                    );
                  })
              )}
            </section>
          )}
          <section className="rounded-xl border border-dashed p-4 text-xs text-muted-foreground">
            Pending founder policy: payer liability, invoice/receipt numbering,
            tax, penalties, refunds/credits, excess allocation, backdated
            corrections, financial grants and approval ceilings. Area-based
            rates and partial-month proration are disabled. No new live
            financial permission is implied by these demo controls.
          </section>
        </>
      )}
      {dialog && s && (
        <DemoDialog
          title={
            {
              rate: "Configure demo service charge",
              generate: "Preview and generate demo drafts",
              issue: "Confirm demo bill issuance",
              payment: "Record pending payment evidence",
              verify: "Verify synthetic payment evidence",
              post: "Allocate and post verified demo payment",
              reverse: "Confirm posting reversal",
              "end-rate": "End future rate applicability",
            }[dialog.kind]
          }
          close={() => setDialog(null)}
        >
          <form className="space-y-4" onSubmit={submit}>
            <p className="text-xs">
              Demo only. No legal bill, external delivery or money movement.
            </p>
            {dialog.kind === "rate" && (
              <>
                <label className="block text-sm">
                  Charge code
                  <input
                    className={controlClass}
                    name="code"
                    required
                    pattern={"[A-Z][A-Z0-9_\\-]*"}
                    maxLength={40}
                    placeholder="MAINT"
                  />
                </label>
                <label className="block text-sm">
                  Description
                  <input
                    className={controlClass}
                    name="name"
                    required
                    maxLength={120}
                  />
                </label>
                <label className="block text-sm">
                  Applicability
                  <select
                    aria-label="Charge applicability"
                    className={controlClass}
                    name="unit"
                  >
                    <option value="">All active building units</option>
                    {s.units
                      .filter((u) => u.active)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          Optional charge for {u.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block text-sm">
                  Monthly amount (PKR)
                  <input
                    className={controlClass}
                    inputMode="decimal"
                    name="amount"
                    required
                  />
                </label>
                <label className="block text-sm">
                  Effective from
                  <input
                    type="date"
                    name="start"
                    defaultValue={period + "-01"}
                    className={controlClass}
                    required
                  />
                </label>
                <label className="block text-sm">
                  Effective until (exclusive, optional)
                  <input type="date" name="end" className={controlClass} />
                </label>
              </>
            )}
            {dialog.kind === "generate" && (
              <>
                <p>
                  Period {period}. Existing unit/month bills remain unchanged.
                </p>
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-semibold">
                    Explicit active units
                  </legend>
                  {s.units
                    .filter((u) => u.active)
                    .map((u) => (
                      <label className="block" key={u.id}>
                        <input
                          type="checkbox"
                          name="units"
                          value={u.id}
                          checked={selected.includes(u.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, u.id]
                                : selected.filter((x) => x !== u.id),
                            )
                          }
                        />{" "}
                        Unit {u.name}
                      </label>
                    ))}
                </fieldset>
                <label className="block text-sm">
                  Due date
                  <input
                    type="date"
                    name="due"
                    defaultValue={period + "-20"}
                    className={controlClass}
                    required
                  />
                </label>
                {previewError && <p role="alert">{previewError}</p>}
                {preview.map((p) => (
                  <div key={p.unitId} className="rounded-lg border p-3 text-sm">
                    Unit {p.unitName}: {money(p.total)} ·{" "}
                    {p.existing ? "Existing — skip unchanged" : "New draft"}
                    {p.lines.map((l, i) => (
                      <p key={i}>
                        {l.name}: {money(l.amount)}
                      </p>
                    ))}
                  </div>
                ))}
              </>
            )}
            {dialog.kind === "payment" && (
              <>
                <label className="block text-sm">
                  Issued bill
                  <select
                    aria-label="Payment bill"
                    name="invoice"
                    defaultValue={dialog.id ?? ""}
                    required
                    className={controlClass}
                  >
                    <option value="">Select bill</option>
                    {s.invoices
                      .filter((i) => i.state === "issued")
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.unitName} · {i.period} ·{" "}
                          {money(balance(s, i.id).toString())} remaining
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block text-sm">
                  Synthetic payer label
                  <input
                    className={controlClass}
                    name="payer"
                    required
                    maxLength={150}
                  />
                </label>
                <label className="block text-sm">
                  Method
                  <select
                    aria-label="Payment method"
                    className={controlClass}
                    name="method"
                  >
                    <option value="cash">Cash evidence</option>
                    <option value="bank_transfer">
                      Bank transfer evidence
                    </option>
                  </select>
                </label>
                <label className="block text-sm">
                  Unique manual reference
                  <input
                    className={controlClass}
                    name="reference"
                    required
                    maxLength={100}
                  />
                </label>
                <label className="block text-sm">
                  Received date
                  <input
                    type="date"
                    name="date"
                    defaultValue={billingDate}
                    max={billingDate}
                    required
                    className={controlClass}
                  />
                </label>
                <label className="block text-sm">
                  Amount (PKR)
                  <input
                    name="amount"
                    inputMode="decimal"
                    required
                    className={controlClass}
                  />
                </label>
                <p className="text-sm">
                  Evidence remains pending; no balance change until independent
                  verification and explicit posting.
                </p>
              </>
            )}
            {dialog.kind === "verify" && (
              <>
                <p>
                  Verify {money(payment?.amount ?? "0")} · {payment?.reference}.
                  Recorder cannot verify their own evidence.
                </p>
                <label className="block text-sm">
                  Verification evidence note
                  <textarea
                    name="evidence"
                    required
                    minLength={3}
                    maxLength={500}
                    className={controlClass}
                  />
                </label>
              </>
            )}
            {dialog.kind === "post" && (
              <>
                <p>
                  Explicitly allocate exactly {money(payment?.amount ?? "0")}.
                  No excess credit or automatic allocation.
                </p>
                {s.invoices
                  .filter((i) => i.state === "issued")
                  .map((i) => (
                    <label key={i.id} className="block text-sm">
                      {i.unitName} · {i.period} · Remaining{" "}
                      {money(balance(s, i.id).toString())}
                      <input
                        aria-label={"Allocation " + i.unitName + " " + i.period}
                        name={"allocation:" + i.id}
                        inputMode="decimal"
                        defaultValue="0"
                        className={controlClass}
                      />
                    </label>
                  ))}
              </>
            )}
            {dialog.kind === "issue" && (
              <p>
                Issue the frozen draft now? Lines and total become immutable.
                Liability is still unassigned; no delivery will occur.
              </p>
            )}
            {dialog.kind === "end-rate" && (
              <label className="block text-sm">
                Effective end (exclusive)
                <input
                  type="date"
                  name="end"
                  min={billingDate}
                  required
                  className={controlClass}
                />
              </label>
            )}
            {dialog.kind === "reverse" && (
              <>
                <p>
                  Reverse the entire posting today, reopen its allocated
                  balances and mark its receipt void. Original evidence and
                  allocations remain. This does not refund money.
                </p>
                <label className="block text-sm">
                  Reversal reason
                  <textarea
                    className={controlClass}
                    name="reason"
                    required
                    minLength={3}
                    maxLength={500}
                  />
                </label>
              </>
            )}
            {(error || m.error) && (
              <p role="alert" className="text-sm text-danger">
                {error || m.error}
              </p>
            )}
            <Button
              type="submit"
              disabled={
                m.pending ||
                !m.can(
                  (
                    {
                      rate: "configure-rate",
                      generate: "generate",
                      issue: "issue",
                      payment: "record-payment",
                      verify: "verify",
                      post: "post",
                      reverse: "reverse",
                      "end-rate": "end-rate",
                    } as const
                  )[dialog.kind],
                ) ||
                (dialog.kind === "generate" &&
                  (!selected.length || !!previewError))
              }
            >
              {m.pending ? "Saving…" : "Confirm demo change"}
            </Button>
          </form>
        </DemoDialog>
      )}
    </div>
  );
}
