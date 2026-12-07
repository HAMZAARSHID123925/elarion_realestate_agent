import {
  commandSchema,
  minor,
  monthEnd,
  refKey,
  balance,
  type State,
  type Scope,
  type Repository,
  type Command,
  type Audit,
} from "./contracts";
const overlaps = (
  a: { start: string; end: string | null },
  b: { start: string; end: string | null },
) => (!b.end || a.start < b.end) && (!a.end || b.start < a.end);
export function createBillingRepository(
  initial: State,
  scope: () => Scope,
  auditCheck: (event: Audit) => void = () => {},
  today: () => string = () => new Date().toISOString().slice(0, 10),
  id: () => string = () => crypto.randomUUID(),
): Repository {
  let state = structuredClone(initial);
  function authorize(
    propertyId: string,
    op: Scope["operations"][number],
    companyId?: string,
  ) {
    const a = scope();
    if (
      !a.active ||
      !a.propertyIds.includes(propertyId) ||
      !a.operations.includes(op) ||
      (companyId && a.companyId !== companyId)
    )
      throw Error("Access denied.");
    return a;
  }
  return {
    async snapshot(propertyId) {
      const a = authorize(propertyId, "read");
      const belongs = (x: { companyId: string; propertyId: string }) =>
        x.companyId === a.companyId && x.propertyId === propertyId;
      return structuredClone({
        revision: state.revision,
        units: state.units.filter(belongs),
        rates: state.rates.filter(belongs),
        invoices: state.invoices.filter(belongs),
        lines: state.lines.filter(belongs),
        payments: state.payments.filter(belongs),
        allocations: state.allocations.filter(belongs),
        receipts: state.receipts.filter(belongs),
        reversals: state.reversals.filter(belongs),
      });
    },
    async mutate(raw) {
      const c = commandSchema.parse(raw),
        a = authorize(c.propertyId, c.operation, c.companyId),
        fingerprint = JSON.stringify(c),
        old = state.requests.find(
          (r) => r.companyId === c.companyId && r.requestId === c.requestId,
        );
      if (old) {
        if (old.fingerprint !== fingerprint)
          throw Error("Request identifier conflict.");
        return;
      }
      if (c.expectedRevision !== state.revision)
        throw Error("Workspace changed. Reload before retrying.");
      const n = structuredClone(state),
        base = { companyId: c.companyId, propertyId: c.propertyId },
        date = today();
      const unit = (uid: string) => {
        const u = n.units.find(
          (u) =>
            u.id === uid &&
            u.companyId === c.companyId &&
            u.propertyId === c.propertyId &&
            u.active,
        );
        if (!u) throw Error("Unit unavailable in this property.");
        return u;
      };
      const invoice = (iid: string) => {
        const i = n.invoices.find(
          (i) =>
            i.id === iid &&
            i.companyId === c.companyId &&
            i.propertyId === c.propertyId,
        );
        if (!i) throw Error("Invoice unavailable.");
        return i;
      };
      const payment = (pid: string) => {
        const p = n.payments.find(
          (p) =>
            p.id === pid &&
            p.companyId === c.companyId &&
            p.propertyId === c.propertyId,
        );
        if (!p) throw Error("Payment unavailable.");
        return p;
      };
      const unique = (rows: { id: string }[], value: string) => {
        if (rows.some((r) => r.id === value))
          throw Error("Identifier already exists.");
      };
      const entityId = "id" in c ? c.id : c.requestId;
      switch (c.operation) {
        case "configure-rate": {
          unique(n.rates, c.id);
          if (c.unitId) unit(c.unitId);
          if (c.end && c.end <= c.start)
            throw Error("Rate end must follow start.");
          if (
            n.rates.some(
              (r) =>
                r.companyId === c.companyId &&
                r.propertyId === c.propertyId &&
                r.code === c.code &&
                (r.unitId === null ||
                  c.unitId === null ||
                  r.unitId === c.unitId) &&
                overlaps(r, { start: c.start, end: c.end }),
            )
          )
            throw Error(
              "Overlapping charge code/applicability; no implicit overrides.",
            );
          n.rates.push({
            id: c.id,
            ...base,
            code: c.code,
            name: c.name,
            unitId: c.unitId,
            amount: c.amount,
            start: c.start,
            end: c.end,
          });
          break;
        }
        case "end-rate": {
          const r = n.rates.find(
            (r) =>
              r.id === c.id &&
              r.companyId === c.companyId &&
              r.propertyId === c.propertyId,
          );
          if (!r || r.end) throw Error("Rate unavailable or already ended.");
          if (c.end <= r.start || c.end < date)
            throw Error("Only a future/current effective end is supported.");
          r.end = c.end;
          break;
        }
        case "generate": {
          if (c.due < c.period + "-01")
            throw Error("Due date precedes billing period.");
          const end = monthEnd(c.period);
          for (const uid of c.unitIds) {
            unit(uid);
            if (
              n.invoices.some(
                (i) =>
                  i.companyId === c.companyId &&
                  i.propertyId === c.propertyId &&
                  i.unitId === uid &&
                  i.period === c.period,
              )
            )
              continue;
            const applicable = n.rates.filter(
              (r) =>
                r.companyId === c.companyId &&
                r.propertyId === c.propertyId &&
                (r.unitId === null || r.unitId === uid) &&
                overlaps(r, { start: c.period + "-01", end }),
            );
            if (!applicable.length)
              throw Error("No explicit applicable charge for a selected unit.");
            if (
              applicable.some(
                (r) => r.start > c.period + "-01" || (r.end && r.end < end),
              )
            )
              throw Error(
                "Partial-month rates require an approved proration policy.",
              );
            const iid = id(),
              total = minor.parse(
                applicable
                  .reduce((v, r) => v + BigInt(r.amount), 0n)
                  .toString(),
              );
            n.invoices.push({
              id: iid,
              ...base,
              unitId: uid,
              unitName: unit(uid).name,
              period: c.period,
              due: c.due,
              state: "draft",
              issuedAt: null,
              total,
            });
            for (const r of applicable)
              n.lines.push({
                id: id(),
                ...base,
                invoiceId: iid,
                rateId: r.id,
                code: r.code,
                description: r.name,
                amount: r.amount,
              });
          }
          break;
        }
        case "issue": {
          const i = invoice(c.id);
          unit(i.unitId);
          if (i.state !== "draft") throw Error("Invoice is already issued.");
          i.state = "issued";
          i.issuedAt = date;
          break;
        }
        case "record-payment": {
          unique(n.payments, c.id);
          const i = invoice(c.invoiceId);
          if (i.state !== "issued")
            throw Error("Only issued bills accept payment evidence.");
          if (c.date < i.issuedAt!)
            throw Error(
              "Advance payments before bill issuance require a policy.",
            );
          if (c.date > date)
            throw Error("Future payment evidence is not supported.");
          const referenceKey = refKey(c.reference);
          if (!referenceKey) throw Error("Reference is required.");
          if (
            n.payments.some(
              (p) =>
                p.companyId === c.companyId &&
                p.method === c.method &&
                p.referenceKey === referenceKey,
            )
          )
            throw Error("Duplicate payment reference.");
          n.payments.push({
            id: c.id,
            ...base,
            invoiceId: c.invoiceId,
            payer: c.payer,
            method: c.method,
            reference: c.reference,
            referenceKey,
            date: c.date,
            amount: c.amount,
            state: "pending",
            recordedBy: a.actorId,
            verifiedBy: null,
            verification: null,
          });
          break;
        }
        case "verify": {
          const p = payment(c.id);
          if (p.state !== "pending") throw Error("Payment is not pending.");
          if (p.recordedBy === a.actorId)
            throw Error("A different verifier is required.");
          p.state = "verified";
          p.verifiedBy = a.actorId;
          p.verification = c.evidence;
          break;
        }
        case "post": {
          const p = payment(c.id);
          if (p.state !== "verified" || !p.verifiedBy)
            throw Error("Verify the payment before posting.");
          if (p.recordedBy === a.actorId)
            throw Error("Recorder cannot post their own payment.");
          if (
            new Set(c.allocations.map((x) => x.invoiceId)).size !==
            c.allocations.length
          )
            throw Error("Duplicate invoice allocation.");
          if (
            c.allocations.reduce((v, x) => v + BigInt(x.amount), 0n) !==
            BigInt(p.amount)
          )
            throw Error(
              "Allocate the exact payment amount; excess credit is disabled.",
            );
          for (const x of c.allocations) {
            const i = invoice(x.invoiceId);
            if (i.state !== "issued" || balance(n, i.id) < BigInt(x.amount))
              throw Error("Allocation exceeds outstanding or targets a draft.");
            n.allocations.push({
              id: id(),
              ...base,
              paymentId: p.id,
              invoiceId: i.id,
              amount: x.amount,
            });
          }
          p.state = "posted";
          const rid = id();
          n.receipts.push({
            id: rid,
            ...base,
            paymentId: p.id,
            number: "DEMO-RCP-" + rid,
            date,
            details: c.allocations
              .map((x) => {
                const i = invoice(x.invoiceId);
                return {
                  invoiceId: i.id,
                  unitName: i.unitName,
                  period: i.period,
                  total: i.total,
                  allocated: x.amount,
                  balanceAfter: (
                    balance(n, i.id) - BigInt(x.amount)
                  ).toString(),
                };
              })
              .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId)),
          });
          break;
        }
        case "reverse": {
          const p = payment(c.id);
          if (
            p.state !== "posted" ||
            n.reversals.some((r) => r.paymentId === p.id)
          )
            throw Error("Only an unreversed posted payment can be reversed.");
          if (p.recordedBy === a.actorId)
            throw Error("A separate reviewer is required.");
          n.reversals.push({
            id: id(),
            ...base,
            paymentId: p.id,
            actorId: a.actorId,
            date,
            reason: c.reason,
          });
          break;
        }
      }
      const event: Audit = {
        ...base,
        actorId: a.actorId,
        action: c.operation,
        entityId,
        requestId: c.requestId,
        affectedInvoiceIds: n.invoices
          .filter(
            (i) =>
              i.companyId === c.companyId &&
              i.propertyId === c.propertyId &&
              (c.operation === "generate"
                ? i.period === c.period && c.unitIds.includes(i.unitId)
                : c.operation === "issue"
                  ? i.id === c.id
                  : c.operation === "record-payment"
                    ? i.id === c.invoiceId
                    : c.operation === "post"
                      ? c.allocations.some((a) => a.invoiceId === i.id)
                      : c.operation === "verify" || c.operation === "reverse"
                        ? n.allocations.some(
                            (a) => a.paymentId === c.id && a.invoiceId === i.id,
                          ) ||
                          n.payments.some(
                            (p) => p.id === c.id && p.invoiceId === i.id,
                          )
                        : false),
          )
          .map((i) => i.id),
        date,
      };
      auditCheck(event);
      n.audit.push(event);
      n.requests.push({ ...base, requestId: c.requestId, fingerprint });
      n.revision++;
      state = n;
    },
  };
}
export function previewBills(
  s: import("./contracts").Snapshot,
  unitIds: string[],
  period: string,
) {
  const end = monthEnd(period);
  return unitIds.map((uid) => {
    const unit = s.units.find((u) => u.id === uid && u.active);
    if (!unit) throw Error("Active unit required.");
    const existing = s.invoices.find(
      (i) => i.unitId === uid && i.period === period,
    );
    if (existing)
      return {
        unitId: uid,
        unitName: existing.unitName,
        existing: true,
        total: existing.total,
        lines: s.lines
          .filter((l) => l.invoiceId === existing.id)
          .map((l) => ({ name: l.description, amount: l.amount })),
      };
    const rates = s.rates.filter(
      (r) =>
        (r.unitId === null || r.unitId === uid) &&
        overlaps(r, { start: period + "-01", end }),
    );
    if (!rates.length)
      throw Error("Configure an explicit charge for every selected unit.");
    if (rates.some((r) => r.start > period + "-01" || (r.end && r.end < end)))
      throw Error("Partial-month rates require an approved proration policy.");
    return {
      unitId: uid,
      unitName: unit.name,
      existing: false,
      total: minor.parse(
        rates.reduce((v, r) => v + BigInt(r.amount), 0n).toString(),
      ),
      lines: rates.map((r) => ({ name: r.name, amount: r.amount })),
    };
  });
}

export type { Command };
