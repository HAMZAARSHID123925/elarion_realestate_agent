import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readDeliveryKeyring } from "../../src/server/activation/keyring";
import { readMailConfiguration } from "../../src/server/staff/mail-configuration";
import {
  createInvitationWorker,
  assertDeliveryRole,
} from "../../src/server/staff/delivery-worker";
import { createResendTransport } from "../../src/server/staff/resend-transport";
import { deniedCapabilities } from "../../src/lib/db/security";
import {
  independentBackends,
  localDisposableOptions,
} from "../support/multi-session";
import { executePhase1Activation } from "../../scripts/lib/phase1-activation-execution";
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import { reconcileSchema } from "../../scripts/reconcile-activation-schema";
import { readFileSync } from "node:fs";

test("keyring enforces unique separated validity-bounded keys, retained IDs and no fallback", async () => {
  const key = "19".repeat(32),
    value = {
      active: "new",
      keys: [
        {
          id: "old",
          hex: "18".repeat(32),
          notBefore: new Date(Date.now() - 10000).toISOString(),
          notAfter: new Date(Date.now() + 60000).toISOString(),
        },
        {
          id: "new",
          hex: key,
          notBefore: new Date(Date.now() - 10000).toISOString(),
          notAfter: new Date(Date.now() + 60000).toISOString(),
        },
      ],
    };
  const ring = readDeliveryKeyring(value, []);
  assert.equal(ring.activeId, "new");
  assert.equal((await ring.lookup("old"))?.toString("hex"), "18".repeat(32));
  assert.equal(await ring.lookup("missing"), null);
  assert.throws(() => readDeliveryKeyring(value, [Buffer.from(key, "hex")]));
  assert.throws(() => readDeliveryKeyring(value, [Buffer.from(key, "utf8")]));
  assert.throws(() => readDeliveryKeyring({ ...value, active: "missing" }, []));
  assert.throws(() =>
    readDeliveryKeyring({ ...value, keys: [value.keys[0], value.keys[0]] }, []),
  );
  assert.throws(() =>
    readDeliveryKeyring(
      {
        ...value,
        keys: [{ ...value.keys[0], notAfter: new Date(0).toISOString() }],
      },
      [],
    ),
  );
});

test("mail configuration stays inactive and rejects owner fallback/partial configuration; role evidence must be complete", () => {
  assert.equal(readMailConfiguration({}), null);
  assert.throws(() =>
    readMailConfiguration({ SECURITY_EMAIL_TRANSPORT: "resend" }),
  );
  const role = {
    ...Object.fromEntries(deniedCapabilities.map((k) => [k, false])),
    current_role: "unitrally_mail_runtime",
    session_role: "unitrally_mail_runtime",
  };
  assertDeliveryRole([role]);
  for (const key of deniedCapabilities)
    assert.throws(() => assertDeliveryRole([{ ...role, [key]: true }]));
  assert.throws(() => assertDeliveryRole([]));
  assert.throws(() =>
    assertDeliveryRole([{ ...role, current_role: "neondb_owner" }]),
  );
});

test("restricted mail worker validates every checkout, treats lost claim as uncertain and never retries", async () => {
  let verify = 0,
    calls = 0,
    destroy = false;
  const worker = createInvitationWorker({
    acquire: async () => ({
      query: async (sql) => {
        calls++;
        if (sql.includes("claim_delivery"))
          throw new Error("synthetic transport");
        return { rows: [] };
      },
      release: (bad) => {
        destroy = bad === true;
      },
    }),
    verify: async () => {
      verify++;
    },
    delivery: {
      origin: "https://unitrally.example.invalid",
      key: async () => null,
      send: async () => {
        throw new Error("Must never send");
      },
    },
  });
  await assert.rejects(worker.runOne(), /reconcile/);
  assert.equal(verify, 1);
  assert.equal(calls, 5);
  assert.equal(destroy, true);
});

test("provider candidate uses fixed HTTPS endpoint/idempotency and redacts failed responses without retries", async () => {
  let calls = 0;
  const transport = createResendTransport(
    {
      from: "sender@example.invalid",
      apiKey: "synthetic-key-only",
      origin: "https://unitrally.example.invalid",
    },
    async (url, options) => {
      calls++;
      assert.equal(url, "https://api.resend.com/emails");
      assert.equal(
        (options?.headers as Record<string, string>)["Idempotency-Key"],
        "synthetic-request",
      );
      return new Response(JSON.stringify({ id: "synthetic-provider-id" }), {
        status: 200,
      });
    },
  );
  await transport(
    {
      kind: "invitation",
      recipient: "recipient@example.invalid",
      url: "https://unitrally.example.invalid/activate#capability=synthetic",
    },
    "synthetic-request",
  );
  assert.equal(calls, 1);
  const fail = createResendTransport(
    {
      from: "sender@example.invalid",
      apiKey: "synthetic-key-only",
      origin: "https://unitrally.example.invalid",
    },
    async () => {
      throw new Error("secret-do-not-expose");
    },
  );
  await assert.rejects(
    fail(
      {
        kind: "invitation",
        recipient: "recipient@example.invalid",
        url: "https://unitrally.example.invalid/activate#secret",
      },
      "synthetic",
    ),
    (e) => {
      assert.doesNotMatch((e as Error).message, /secret/);
      return true;
    },
  );
});

test("independent-session infrastructure rejects a queued single backend and all remote database targets", async () => {
  const one = { query: async () => ({ rows: [{ pid: 1 }] }) };
  await assert.rejects(independentBackends(one, one));
  await independentBackends(one, {
    query: async () => ({ rows: [{ pid: 2 }] }),
  });
  assert.throws(() =>
    localDisposableOptions(
      "postgres://test:test@remote.neon.tech/neondb",
      "unitrally-native-disposable",
    ),
  );
  assert.throws(() =>
    localDisposableOptions(
      "postgres://test:test@127.0.0.1/unitrally_native_test",
      undefined,
    ),
  );
  assert.equal(
    localDisposableOptions(
      "postgres://test:test@127.0.0.1/unitrally_native_test",
      "unitrally-native-disposable",
    ).database,
    "unitrally_native_test",
  );
});

test("exact package execution rejects absent approval/target before DDL and exposes no provider error", async () => {
  const { plan, sql } = compilePhase1Activation();
  let calls = 0;
  const client = {
    query: async () => {
      calls++;
      return { rows: [] };
    },
  };
  const approval = {
    bundleHash: plan.bundleHash,
    sqlHash: createHash("sha256").update(sql).digest("hex"),
    reference: "SYNTHETIC_ONLY",
    baseline:
      "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83",
    approvedAt: new Date().toISOString(),
  };
  await assert.rejects(
    executePhase1Activation(client, { ...approval, bundleHash: "wrong" }),
  );
  assert.equal(calls, 0);
  await assert.rejects(executePhase1Activation(client, approval));
  assert.equal(calls, 3); // BEGIN READ ONLY, identity, ROLLBACK
});

test("forward Drizzle head matches only activation-owned intervals and preserves original history", async () => {
  const result = await reconcileSchema();
  assert.equal(result.sql.length, 3);
  assert.equal(
    result.snapshot,
    readFileSync(
      new URL("../../db/activation-head/0002_snapshot.json", import.meta.url),
      "utf8",
    ),
  );
});
