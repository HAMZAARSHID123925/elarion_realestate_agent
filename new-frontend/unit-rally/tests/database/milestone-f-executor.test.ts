import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  executeF,
  reconcileF,
  hashEvidence,
  type FApproval,
} from "../../scripts/lib/milestone-f-execution";
import { checkMilestoneF } from "../../scripts/check-milestone-f";
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import {
  activationIdentity,
  activationPostconditions,
} from "../../scripts/lib/phase1-activation-execution";
import { SecurityExecutionError } from "../../scripts/lib/milestone-a-execution";

function fixture() {
  const pkg = checkMilestoneF(),
    { plan } = compilePhase1Activation();
  const expiry = new Date(Date.now() + 3600000);
  const approval: FApproval = {
    status: "APPROVED",
    reference: "OFFLINE TEST ONLY",
    approvedAt: new Date().toISOString(),
    expiresAt: expiry.toISOString(),
    packageSha256: pkg.packageSha256,
    accessSqlSha256: pkg.accessSqlSha256,
    baselineSha256: hashEvidence({ stable: true }),
    target: {
      project: "damp-sun-42828904",
      branch: "br-solitary-dawn-b400xlnv",
      database: "neondb",
    },
    scope: "F2_V2_RESTRICTED_LOGIN_RETAIN_TEMP_PRIVATE_BOOTSTRAP_ONLY",
    retainedTempRiskAccepted: true,
  };
  const verifier = (n: number) =>
    `SCRAM-SHA-256$4096:${Buffer.alloc(16, n).toString("base64")}$${Buffer.alloc(32, n).toString("base64")}:${Buffer.alloc(32, n + 1).toString("base64")}`;
  const input = {
    contextKey: Buffer.alloc(32, 42),
    expiresAt: expiry,
    operatorPasswordHash: "ab".repeat(16) + ":" + "cd".repeat(64),
    verifiers: { runtime: verifier(1), auth: verifier(3), mail: verifier(5) },
  };
  const foundation = loadPackage().migrations.map((m) => m.sha256);
  const h = [
    [
      "PHASE1_MILESTONE_A",
      createHash("sha256")
        .update(
          plan.files
            .slice(0, 4)
            .map((f) => f.sha256)
            .join("\n"),
        )
        .digest("hex"),
    ],
    ["PHASE1_MILESTONE_B", plan.files[4]!.sha256],
    ["PHASE1_MILESTONE_C", plan.files[5]!.sha256],
    ["PHASE1_MILESTONE_E_WORKER", plan.files[6]!.sha256],
    ["PHASE1_FINAL_ACTIVATION", plan.bundleHash],
  ];
  const roles = [
    "unitrally_runtime",
    "unitrally_auth_runtime",
    "unitrally_mail_runtime",
    "unitrally_policy_owner",
    "unitrally_access_owner",
    "unitrally_onboarding_owner",
    "unitrally_building_owner",
    "unitrally_staff_owner",
  ];
  let staged = false,
    committed = false,
    lost = false,
    fail = false,
    drift = false,
    unsafe = false,
    temp = true;
  const calls: string[] = [];
  const c = {
    query: async (s: string) => {
      calls.push(s);
      const installed = staged || committed;
      if (s === activationIdentity)
        return {
          rows: [
            {
              ...plan.target,
              session_operator: plan.target.operator,
              version: 180006,
            },
          ],
        };
      if (s.startsWith("SELECT package_id,"))
        return {
          rows: [
            ...h,
            ...(installed
              ? [["PHASE1_MILESTONE_F2_V2_DEVELOPMENT", pkg.packageSha256]]
              : []),
          ].map(([package_id, content_sha256]) => ({
            package_id,
            content_sha256,
          })),
        };
      if (s.startsWith("SELECT rolname,rolcanlogin"))
        return {
          rows: roles.map((rolname, i) => ({
            rolname,
            rolcanlogin: installed && i < 3,
            rolconnlimit: [6, 6, 2][i] ?? -1,
            rolvaliduntil: expiry,
            rolsuper: unsafe,
            rolbypassrls: false,
            rolinherit: false,
            rolcreaterole: false,
            rolcreatedb: false,
            rolreplication: false,
            temp,
            create_db: false,
          })),
        };
      if (s === activationPostconditions)
        return {
          rows: [
            {
              forced_tables: 30,
              restricted_roles: installed ? 5 : 8,
              public_policies: 0,
              security_functions: 16,
              building_functions: 4,
              staff_functions: 10,
              public_execute: 0,
              history: [
                ...h,
                ...(installed
                  ? [["PHASE1_MILESTONE_F2_V2_DEVELOPMENT", pkg.packageSha256]]
                  : []),
              ].map(([id, hash]) => [id, hash, pkg.target, foundation]),
            },
          ],
        };
      if (s.startsWith("SELECT hash FROM drizzle"))
        return { rows: foundation.map((hash) => ({ hash })) };
      if (s.includes("AS evidence"))
        return { rows: [{ evidence: { stable: !drift } }] };
      if (s.includes("AS exposed")) return { rows: [{ exposed: 0 }] };
      if (s.includes("AS unsafe")) return { rows: [{ unsafe: 0 }] };
      if (s.includes("count(*)::int FROM unitrally_security.context_keys"))
        return {
          rows: [
            {
              keys: installed ? 1 : 0,
              users: installed ? 1 : 0,
              accounts: installed ? 1 : 0,
              recipes: installed ? 1 : 0,
              operators: installed ? 1 : 0,
            },
          ],
        };
      if (s.startsWith("SELECT EXISTS"))
        return {
          rows: [
            {
              key_ok: true,
              user_ok: true,
              operator_ok: true,
              account_ok: true,
              recipe_ok: true,
            },
          ],
        };
      if (s.startsWith("SELECT count(*)::int AS n FROM"))
        return { rows: [{ n: 0 }] };
      if (s.startsWith("SELECT pg_try_advisory_xact_lock"))
        return { rows: [{ locked: true }] };
      if (s.includes("DO $guard$")) {
        if (fail) throw new Error("synthetic SQL failure");
        staged = true;
      }
      if (s === "COMMIT") {
        committed = true;
        staged = false;
        if (lost) throw new Error("synthetic lost acknowledgement");
      }
      if (s === "ROLLBACK") staged = false;
      return { rows: [] };
    },
  };
  return {
    c,
    approval,
    input,
    calls,
    setLost: () => {
      lost = true;
    },
    setFail: () => {
      fail = true;
    },
    setDrift: () => {
      drift = true;
    },
    setTempDenied: () => {
      temp = false;
    },
    setUnsafe: () => {
      unsafe = true;
    },
  };
}
test("F executor rejects absent approval and private input before any query", async () => {
  const f = fixture();
  await assert.rejects(executeF(f.c, {}, f.input), SecurityExecutionError);
  assert.equal(f.calls.length, 0);
  await assert.rejects(
    executeF(f.c, f.approval, { ...f.input, contextKey: Buffer.alloc(32) }),
    SecurityExecutionError,
  );
  assert.equal(f.calls.length, 0);
});
test("F executor commits once and fresh SELECT-only reconciliation identifies exact installed state", async () => {
  const f = fixture();
  assert.equal((await executeF(f.c, f.approval, f.input)).status, "COMMITTED");
  const start = f.calls.length;
  assert.equal(
    (await reconcileF(f.c, f.approval)).status,
    "MATCHING_F_INSTALLATION",
  );
  assert.ok(
    f.calls
      .slice(start)
      .every((s) => /^(SELECT|BEGIN.*READ ONLY|ROLLBACK)/.test(s)),
  );
  await assert.rejects(executeF(f.c, f.approval, f.input));
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 1);
});
test("F lost COMMIT acknowledgement is UNKNOWN and is never retried", async () => {
  const f = fixture();
  f.setLost();
  await assert.rejects(
    executeF(f.c, f.approval, f.input),
    (e) => e instanceof SecurityExecutionError && e.outcome === "UNKNOWN",
  );
  assert.equal(
    (await reconcileF(f.c, f.approval)).status,
    "MATCHING_F_INSTALLATION",
  );
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 1);
});
test("F SQL failure rolls back; baseline drift and unsafe service attributes fail closed", async () => {
  const f = fixture();
  f.setFail();
  await assert.rejects(
    executeF(f.c, f.approval, f.input),
    (e) => e instanceof SecurityExecutionError && e.outcome === "ROLLED_BACK",
  );
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 0);
  const d = fixture();
  d.setDrift();
  await assert.rejects(executeF(d.c, d.approval, d.input));
  assert.ok(!d.calls.some((s) => s.startsWith("LOCK TABLE")));
  const u = fixture();
  u.setUnsafe();
  await assert.rejects(reconcileF(u.c, u.approval));
});

test("F2 v2 rejects legacy approval, unaccepted TEMP risk, overlong lease and TEMP postcondition drift", async () => {
  for (const patch of [
    {
      scope: "F_RESTRICTED_LOGIN_TEMP_PRIVATE_BOOTSTRAP_ONLY",
      disconnectedTempConsumersConfirmed: true,
    },
    { retainedTempRiskAccepted: false },
    { expiresAt: new Date(Date.now() + 7200000).toISOString() },
  ]) {
    const f = fixture();
    await assert.rejects(executeF(f.c, { ...f.approval, ...patch }, f.input));
    assert.equal(f.calls.length, 0);
  }
  const f = fixture();
  await executeF(f.c, f.approval, f.input);
  f.setTempDenied();
  await assert.rejects(reconcileF(f.c, f.approval));
});
