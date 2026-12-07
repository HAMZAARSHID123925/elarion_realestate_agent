import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import {
  billingFixtures,
  billingScope,
  billingDate,
  demoId as id,
  demoCompany as companyId,
  demoProperty as propertyId,
} from "../../src/lib/demo/billing";
import {
  monthEnd,
  parsePkr,
  balance,
  metrics,
  invoiceStatus,
  money,
  type Audit,
} from "../../src/lib/billing/contracts";
import {
  createBillingRepository,
  previewBills,
} from "../../src/lib/billing/repository";
import {
  createPreparedBillingRepository,
  type BillingUnitOfWork,
} from "../../src/server/billing/postgres-repository";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { createBillingService } from "../../src/server/billing/service";
let seq = 1000;
const base = (revision: number) => ({
  companyId,
  propertyId,
  expectedRevision: revision,
  requestId: id(seq++),
});
test("Phase 3 exact money, monthly idempotency, separate verification, partial/final postings and retained reversal", async () => {
  let scope = billingScope();
  const audit: Audit[] = [];
  const repo = createBillingRepository(
    billingFixtures(),
    () => scope,
    (e) => {
      audit.push(e);
    },
    () => billingDate,
    () => id(seq++),
  );
  const send = async (operation: string, fields: Record<string, unknown>) =>
    repo.mutate({
      ...base((await repo.snapshot(propertyId)).revision),
      operation,
      ...fields,
    });
  assert.equal(monthEnd("0001-01"), "0001-02-01");
  assert.equal(monthEnd("0099-12"), "0100-01-01");
  assert.equal(parsePkr("0.10"), "10");
  assert.equal(parsePkr("0.20"), "20");
  assert.equal(
    (BigInt(parsePkr("0.10")) + BigInt(parsePkr("0.20"))).toString(),
    "30",
  );
  for (const v of ["NaN", "Infinity", "-1", "1.001", "1e2", "1,000"])
    assert.throws(() => parsePkr(v));
  assert.equal(money("800001"), "PKR 8,000.01");
  await send("configure-rate", {
    id: id(100),
    code: "MAINT",
    name: "Synthetic monthly service",
    unitId: null,
    amount: "800000",
    start: "2026-11-01",
    end: null,
  });
  assert.equal(
    previewBills(await repo.snapshot(propertyId), [id(20), id(21)], "2026-11")
      .length,
    2,
  );
  const generate = {
    ...base(1),
    operation: "generate",
    period: "2026-11",
    due: "2026-11-20",
    unitIds: [id(20), id(21)],
  };
  await repo.mutate(generate);
  await repo.mutate(generate);
  assert.equal(audit.length, 2);
  await send("generate", {
    period: "2026-11",
    due: "2026-11-20",
    unitIds: [id(20), id(21)],
  });
  assert.equal((await repo.snapshot(propertyId)).invoices.length, 2);
  for (const i of (await repo.snapshot(propertyId)).invoices)
    await send("issue", { id: i.id });
  const bill = (await repo.snapshot(propertyId)).invoices[0]!;
  await send("record-payment", {
    id: id(110),
    invoiceId: bill.id,
    payer: "Synthetic payer",
    method: "bank_transfer",
    reference: "BANK-001",
    date: billingDate,
    amount: "400000",
  });
  assert.equal(balance(await repo.snapshot(propertyId), bill.id), 800000n);
  await assert.rejects(
    send("record-payment", {
      id: id(111),
      invoiceId: bill.id,
      payer: "Synthetic payer",
      method: "bank_transfer",
      reference: " bank-001 ",
      date: billingDate,
      amount: "400000",
    }),
    /Duplicate/,
  );
  scope = { ...billingScope(), operations: ["read", "verify"] };
  await assert.rejects(
    send("verify", { id: id(110), evidence: "Synthetic bank evidence" }),
    /different verifier/,
  );
  scope = billingScope("verifier");
  await send("verify", { id: id(110), evidence: "Synthetic bank evidence" });
  assert.equal(balance(await repo.snapshot(propertyId), bill.id), 800000n);
  await assert.rejects(
    send("post", {
      id: id(110),
      allocations: [{ invoiceId: bill.id, amount: "300000" }],
    }),
    /exact payment/,
  );
  await send("post", {
    id: id(110),
    allocations: [{ invoiceId: bill.id, amount: "400000" }],
  });
  let s = await repo.snapshot(propertyId);
  assert.equal(balance(s, bill.id), 400000n);
  assert.equal(invoiceStatus(s, bill, billingDate), "partially paid");
  assert.equal(s.receipts.length, 1);
  assert.equal(balance(s, bill.id, "2026-10-31"), 800000n);
  assert.equal(invoiceStatus(s, bill, "2026-10-31"), "not issued as of date");
  scope = billingScope();
  await send("record-payment", {
    id: id(112),
    invoiceId: bill.id,
    payer: "Synthetic payer",
    method: "cash",
    reference: "CASH-002",
    date: billingDate,
    amount: "400000",
  });
  scope = billingScope("verifier");
  await send("verify", { id: id(112), evidence: "Synthetic cash dual check" });
  await send("post", {
    id: id(112),
    allocations: [{ invoiceId: bill.id, amount: "400000" }],
  });
  s = await repo.snapshot(propertyId);
  assert.equal(invoiceStatus(s, bill, billingDate), "paid");
  assert.deepEqual(metrics(s, "2026-11", billingDate), {
    billed: "1600000",
    collected: "800000",
    outstanding: "800000",
    overdue: "0",
  });
  await send("reverse", {
    id: id(112),
    reason: "Synthetic incorrect posting reversal",
  });
  s = await repo.snapshot(propertyId);
  assert.equal(balance(s, bill.id), 400000n);
  assert.equal(s.receipts.length, 2);
  assert.equal(s.receipts[0]?.details[0]?.balanceAfter, "400000");
  assert.equal(s.receipts[1]?.details[0]?.balanceAfter, "0");
  assert.equal(s.payments.filter((p) => p.state === "posted").length, 2);
  assert.equal(s.reversals.length, 1);
  await assert.rejects(
    send("reverse", { id: id(112), reason: "Duplicate reversal" }),
  );
  assert.equal(invoiceStatus(s, bill, "2026-11-21"), "overdue");
});
test("Phase 3 denies tenant/property spoof, revocation, financial drift and audit failures; concurrent generation has one winner", async () => {
  let scope = billingScope();
  let fail = false;
  const r = createBillingRepository(
    billingFixtures(),
    () => scope,
    () => {
      if (fail) throw Error("Synthetic audit failure");
    },
    () => billingDate,
    () => id(seq++),
  );
  const rate = {
    ...base(0),
    operation: "configure-rate",
    id: id(200),
    code: "MAINT",
    name: "Synthetic charge",
    amount: "100",
    unitId: null,
    start: "2026-11-01",
    end: null,
  };
  await assert.rejects(
    r.mutate({ ...rate, companyId: id(999) }),
    /Access denied/,
  );
  await assert.rejects(r.snapshot(id(999)), /Access denied/);
  fail = true;
  await assert.rejects(r.mutate(rate), /audit/);
  assert.equal((await r.snapshot(propertyId)).rates.length, 0);
  fail = false;
  await r.mutate(rate);
  const c = {
    ...base(1),
    operation: "generate",
    period: "2026-11",
    due: "2026-11-20",
    unitIds: [id(20)],
  };
  const outcomes = await Promise.allSettled([
    r.mutate(c),
    r.mutate({ ...c, requestId: id(seq++) }),
  ]);
  assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
  assert.equal((await r.snapshot(propertyId)).invoices.length, 1);
  await assert.rejects(
    r.mutate({
      ...base(2),
      operation: "generate",
      period: "2026-12",
      due: "2026-12-20",
      unitIds: [id(22)],
    }),
    /unavailable/,
  );
  scope = { ...billingScope(), active: false };
  await assert.rejects(r.snapshot(propertyId));
  await assert.rejects(r.mutate(c));
  const bad = {
    snapshot: async () => ({
      ...(await createBillingRepository(
        billingFixtures(),
        billingScope,
      ).snapshot(propertyId)),
      units: [{ ...billingFixtures().units[0]!, companyId: id(999) }],
    }),
    mutate: async () => {},
  };
  await assert.rejects(
    createBillingService(bad, companyId).snapshot(propertyId),
  );
});
test("Phase 3 partial-month policy blocks generation and unit-specific charges never silently override", async () => {
  const repo = createBillingRepository(
    billingFixtures(),
    billingScope,
    () => {},
    () => billingDate,
  );
  await repo.mutate({
    ...base(0),
    operation: "configure-rate",
    id: id(220),
    code: "MAINT",
    name: "Partial fixture",
    unitId: null,
    amount: "100",
    start: "2026-11-15",
    end: null,
  });
  await assert.rejects(
    repo.mutate({
      ...base(1),
      operation: "generate",
      period: "2026-11",
      due: "2026-11-20",
      unitIds: [id(20)],
    }),
    /proration/,
  );
  await assert.rejects(
    repo.mutate({
      ...base(1),
      operation: "configure-rate",
      id: id(221),
      code: "MAINT",
      name: "Implicit override",
      unitId: id(20),
      amount: "50",
      start: "2026-11-01",
      end: null,
    }),
    /Overlapping/,
  );
  assert.equal((await repo.snapshot(propertyId)).invoices.length, 0);
});
test("Phase 3 actual normalized SQL adapter: deny-only RLS, immutable financial history, exact posting, overpay rollback and audit atomicity", async () => {
  const sql = readFileSync(
    new URL(
      "../../db/phase3-candidates/0004_billing_candidate.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const manifest = JSON.parse(
    readFileSync(
      new URL("../../db/phase3-candidates/manifest.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(createHash("sha256").update(sql).digest("hex"), manifest.sha256);
  assert.doesNotMatch(
    sql,
    /CREATE ROLE|DISABLE ROW LEVEL|NO FORCE ROW|INSERT INTO.*permissions/,
  );
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOBYPASSRLS; CREATE ROLE unitrally_auth_runtime NOLOGIN NOBYPASSRLS; CREATE ROLE unitrally_mail_runtime NOLOGIN NOBYPASSRLS;",
    );
    for (const m of loadPackage().migrations) await db.exec(m.sql);
    await db.exec(
      readFileSync(
        new URL(
          "../../db/phase2-candidates/0003_people_occupancy.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(sql);
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM pg_class WHERE relname LIKE 'billing_%' AND relrowsecurity AND relforcerowsecurity",
        )
      ).rows[0]?.n,
      9,
    );
    await db.query(
      "INSERT INTO public.companies(id,name) VALUES($1,'Synthetic Billing'),($2,'Synthetic Foreign')",
      [companyId, id(900)],
    );
    await db.query(
      "INSERT INTO public.properties(id,company_id,name) VALUES($1,$2,'Synthetic billing property')",
      [propertyId, companyId],
    );
    await db.query(
      "INSERT INTO public.floors(id,company_id,property_id,label) VALUES($1,$2,$3,'Ground')",
      [id(99), companyId, propertyId],
    );
    await db.query(
      "INSERT INTO public.units(id,company_id,property_id,floor_id,unit_number) VALUES($1,$2,$3,$4,'E-101')",
      [id(20), companyId, propertyId, id(99)],
    );
    const today = (
        await db.query<{ date: string }>(
          "SELECT (current_timestamp AT TIME ZONE 'Asia/Karachi')::date::text date",
        )
      ).rows[0]!.date,
      period = today.slice(0, 7);
    let scope = billingScope(),
      failAudit = false;
    const principal = await resolvePrincipal(
      async () => ({
        user: {
          id: "synthetic-billing",
          email: "synthetic@example.invalid",
          emailVerified: true,
        },
        session: {
          id: "synthetic-session",
          userId: "synthetic-billing",
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
      new Headers(),
    );
    const client = {
      query: async (text: string, values?: readonly unknown[]) =>
        db.query<Record<string, unknown>>(text, values ? [...values] : []),
    };
    const uow: BillingUnitOfWork = {
      async run(_principal, _company, _property, _op, work) {
        await db.exec("BEGIN");
        try {
          const result = await work({
            client,
            scope,
            appendAudit: async (e) => {
              if (failAudit) throw Error("Synthetic audit failure");
              await db.query(
                "INSERT INTO public.audit_events(company_id,property_id,actor_type,actor_id,action,entity_type,entity_id) VALUES($1,$2,'synthetic',$3,$4,'billing',$5)",
                [e.companyId, e.propertyId, e.actorId, e.action, e.entityId],
              );
            },
          });
          await db.exec("COMMIT");
          return result;
        } catch (e) {
          await db.exec("ROLLBACK");
          throw e;
        }
      },
    };
    const repo = createPreparedBillingRepository(uow, principal, companyId);
    const send = async (operation: string, fields: Record<string, unknown>) =>
      repo.mutate({
        ...base((await repo.snapshot(propertyId)).revision),
        operation,
        ...fields,
      });
    await send("configure-rate", {
      id: id(300),
      code: "MAINT",
      name: "Synthetic fixed charge",
      unitId: null,
      amount: "800000",
      start: period + "-01",
      end: null,
    });
    await send("generate", { period, due: period + "-20", unitIds: [id(20)] });
    const bill = (await repo.snapshot(propertyId)).invoices[0]!;
    await send("issue", { id: bill.id });
    await assert.rejects(
      db.query(
        "UPDATE public.billing_invoice_lines SET amount_minor=1 WHERE invoice_id=$1",
        [bill.id],
      ),
    );
    await assert.rejects(
      db.query("UPDATE public.billing_invoices SET total_minor=1 WHERE id=$1", [
        bill.id,
      ]),
    );
    const record = {
      ...base(3),
      operation: "record-payment",
      id: id(301),
      invoiceId: bill.id,
      payer: "Synthetic payer",
      method: "bank_transfer",
      reference: "PG-BANK-001",
      date: today,
      amount: "400000",
    };
    await repo.mutate(record);
    await repo.mutate(record);
    assert.equal((await repo.snapshot(propertyId)).payments.length, 1);
    scope = billingScope("verifier");
    await send("verify", { id: id(301), evidence: "Synthetic verification" });
    failAudit = true;
    await assert.rejects(
      send("post", {
        id: id(301),
        allocations: [{ invoiceId: bill.id, amount: "400000" }],
      }),
      /audit/,
    );
    assert.equal((await repo.snapshot(propertyId)).receipts.length, 0);
    assert.equal(
      (await repo.snapshot(propertyId)).payments[0]?.state,
      "verified",
    );
    failAudit = false;
    await send("post", {
      id: id(301),
      allocations: [{ invoiceId: bill.id, amount: "400000" }],
    });
    assert.equal(balance(await repo.snapshot(propertyId), bill.id), 400000n);
    await assert.rejects(
      db.query("DELETE FROM public.billing_payments WHERE id=$1", [id(301)]),
    );
    await assert.rejects(
      db.query(
        "UPDATE public.billing_payments SET reference='changed' WHERE id=$1",
        [id(301)],
      ),
    );
    scope = billingScope();
    await send("record-payment", {
      id: id(302),
      invoiceId: bill.id,
      payer: "Synthetic payer",
      method: "cash",
      reference: "PG-CASH-002",
      date: today,
      amount: "900000",
    });
    scope = billingScope("verifier");
    await send("verify", { id: id(302), evidence: "Synthetic evidence" });
    await db.exec("BEGIN");
    try {
      await db.query(
        "UPDATE public.billing_payments SET state='posted' WHERE id=$1",
        [id(302)],
      );
      await db.query(
        "INSERT INTO public.billing_allocations(id,company_id,property_id,payment_id,invoice_id,amount_minor) VALUES($1,$2,$3,$4,$5,900000)",
        [id(303), companyId, propertyId, id(302), bill.id],
      );
      await db.query(
        "INSERT INTO public.billing_receipts(id,company_id,property_id,payment_id,receipt_number,receipt_date,details) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id(304),
          companyId,
          propertyId,
          id(302),
          "DEMO-RCP-" + id(304),
          today,
          JSON.stringify([
            {
              invoiceId: bill.id,
              unitName: bill.unitName,
              period,
              total: "800000",
              allocated: "900000",
              balanceAfter: "-500000",
            },
          ]),
        ],
      );
      await assert.rejects(db.exec("COMMIT"), /overpayment/);
    } finally {
      await db.exec("ROLLBACK");
    }
    assert.equal(
      (await repo.snapshot(propertyId)).payments.find((p) => p.id === id(302))
        ?.state,
      "verified",
    );
    await send("reverse", {
      id: id(301),
      reason: "Synthetic reviewed reversal",
    });
    assert.equal(balance(await repo.snapshot(propertyId), bill.id), 800000n);
    assert.equal((await repo.snapshot(propertyId)).receipts.length, 1);
    await db.exec(
      "GRANT SELECT ON public.billing_payments TO unitrally_runtime; SET ROLE unitrally_runtime;",
    );
    assert.equal(
      (await db.query("SELECT * FROM public.billing_payments")).rows.length,
      0,
    );
    await db.exec("RESET ROLE;");
    assert.equal(
      (
        await db.query<{ ok: boolean }>(
          "SELECT has_function_privilege('unitrally_runtime','public.billing_row_guard()','EXECUTE') ok",
        )
      ).rows[0]?.ok,
      false,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO public.billing_allocations(id,company_id,property_id,payment_id,invoice_id,amount_minor) VALUES($1,$2,$3,$4,$5,1)",
        [id(305), id(900), propertyId, id(301), bill.id],
      ),
    );
    scope = { ...billingScope(), active: false };
    await assert.rejects(repo.snapshot(propertyId));
  } finally {
    await db.close();
  }
});

test("Phase 3 simultaneous last-balance postings: one receipt, stale rejection and overpay denial after refresh", async () => {
  let scope = billingScope();
  const repo = createBillingRepository(
    billingFixtures(),
    () => scope,
    () => {},
    () => billingDate,
    () => id(seq++),
  );
  const send = async (operation: string, fields: Record<string, unknown>) =>
    repo.mutate({
      ...base((await repo.snapshot(propertyId)).revision),
      operation,
      ...fields,
    });
  await send("configure-rate", {
    id: id(701),
    code: "MAINT",
    name: "Synthetic race charge",
    unitId: null,
    amount: "100",
    start: "2026-11-01",
    end: null,
  });
  await send("generate", {
    period: "2026-11",
    due: "2026-11-20",
    unitIds: [id(20)],
  });
  const bill = (await repo.snapshot(propertyId)).invoices[0]!;
  await send("issue", { id: bill.id });
  for (const n of [702, 703])
    await send("record-payment", {
      id: id(n),
      invoiceId: bill.id,
      payer: "Synthetic race payer",
      method: "cash",
      reference: "RACE-" + n,
      date: billingDate,
      amount: "100",
    });
  scope = billingScope("verifier");
  for (const n of [702, 703])
    await send("verify", {
      id: id(n),
      evidence: "Synthetic dual verification",
    });
  const revision = (await repo.snapshot(propertyId)).revision;
  const first = {
    ...base(revision),
    operation: "post",
    id: id(702),
    allocations: [{ invoiceId: bill.id, amount: "100" }],
  };
  const outcomes = await Promise.allSettled([
    repo.mutate(first),
    repo.mutate({
      ...base(revision),
      operation: "post",
      id: id(703),
      allocations: [{ invoiceId: bill.id, amount: "100" }],
    }),
  ]);
  assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
  await repo.mutate(first);
  assert.equal((await repo.snapshot(propertyId)).receipts.length, 1);
  assert.equal(balance(await repo.snapshot(propertyId), bill.id), 0n);
  await assert.rejects(
    send("post", {
      id: id(703),
      allocations: [{ invoiceId: bill.id, amount: "100" }],
    }),
    /exceeds/,
  );
});
