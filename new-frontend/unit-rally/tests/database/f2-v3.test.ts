import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  executeF3 as executeF,
  reconcileF3 as reconcileF,
  v3Approval,
} from "../../scripts/lib/f2-v3-execution";
import { hashEvidence } from "../../scripts/lib/milestone-f-execution";
import { checkF2V3 as checkMilestoneF } from "../../scripts/check-f2-v3";
import type { z } from "zod";
type FApproval = z.infer<typeof v3Approval>;
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import {
  activationIdentity,
  activationPostconditions,
} from "../../scripts/lib/phase1-activation-execution";
import { SecurityExecutionError } from "../../scripts/lib/milestone-a-execution";
import {
  F2DiagnosticError,
  sanitizeFailure,
  reconcileFailure,
} from "../../scripts/lib/f2-v3-diagnostics";
import { PGlite } from "@electric-sql/pglite";
import { stableEvidence } from "../../scripts/lib/milestone-f-execution";
import { executeF as originalExecute } from "../../scripts/lib/milestone-f-execution";

function fixture() {
  const pkg = checkMilestoneF(),
    { plan } = compilePhase1Activation();
  const expiry = new Date(Date.now() + 3600000);
  const approval: FApproval = {
    status: "APPROVED",
    executorRevision: 3,
    executorSha256: pkg.executorSha256,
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
    temp = true,
    searchPath = "public",
    pathSensitive = false,
    postFail = false,
    injectedError: unknown,
    rollbackFails = false;
  const calls: string[] = [];
  const c = {
    query: async (s: string) => {
      calls.push(s);
      if (s === "SET LOCAL search_path=pg_catalog,pg_temp")
        searchPath = "canonical";
      if (s.startsWith("BEGIN")) searchPath = "public";
      if (s === "ROLLBACK") {
        if (rollbackFails && calls.some((q) => q.includes("DO $guard$")))
          throw Error("private rollback failure");
        searchPath = "public";
      }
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
              forced_tables: installed && postFail ? 29 : 30,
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
        return {
          rows: [
            {
              evidence: {
                stable:
                  !drift && (!pathSensitive || searchPath === "canonical"),
              },
            },
          ],
        };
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
        if (fail) throw injectedError ?? new Error("synthetic SQL failure");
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
    setPathSensitive: () => {
      pathSensitive = true;
    },
    setPostFail: () => {
      postFail = true;
    },
    inject: (e: unknown) => {
      fail = true;
      injectedError = e;
    },
    failRollback: () => {
      rollbackFails = true;
    },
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
      .every((s) =>
        /^(SELECT|BEGIN.*READ ONLY|ROLLBACK|SET LOCAL search_path=pg_catalog,pg_temp$)/.test(
          s,
        ),
      ),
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

test("actual PostgreSQL reproduces v2 fingerprint drift without any catalog change", async () => {
  const db = new PGlite();
  try {
    assert.equal(
      (
        await db.query<{ version: string }>(
          "SELECT current_setting('server_version') version",
        )
      ).rows[0]?.version,
      "18.6",
    );
    await db.exec(
      "CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id int,hash text,created_at bigint); CREATE TABLE public.parent(id int PRIMARY KEY); CREATE TABLE public.child(parent_id int REFERENCES public.parent(id))",
    );
    await db.exec("BEGIN READ ONLY; SET LOCAL search_path=public");
    const before = (
      await db.query<{ evidence: Record<string, unknown> }>(stableEvidence)
    ).rows[0]!.evidence;
    await db.exec("SET LOCAL search_path=pg_catalog,pg_temp");
    const after = (
      await db.query<{ evidence: Record<string, unknown> }>(stableEvidence)
    ).rows[0]!.evidence;
    assert.notEqual(hashEvidence(before), hashEvidence(after));
    assert.deepEqual(
      Object.keys(before).filter(
        (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
      ),
      ["constraints"],
    );
    assert.match(JSON.stringify(after.constraints), /REFERENCES public.parent/);
    await db.exec(
      "ROLLBACK; BEGIN READ ONLY; SET LOCAL search_path=pg_catalog,pg_temp",
    );
    assert.equal(
      hashEvidence(
        (await db.query<{ evidence: unknown }>(stableEvidence)).rows[0]!
          .evidence,
      ),
      hashEvidence(after),
    );
    await db.exec("ROLLBACK");
  } finally {
    await db.close();
  }
});

test("v3 canonicalizes every read-only fingerprint before preflight and after rollback", async () => {
  const f = fixture();
  f.setPathSensitive();
  assert.equal((await executeF(f.c, f.approval, f.input)).status, "COMMITTED");
  assert.equal(
    (await reconcileF(f.c, f.approval)).status,
    "MATCHING_F_INSTALLATION",
  );
  assert.ok(
    f.calls.filter((s) => s === "SET LOCAL search_path=pg_catalog,pg_temp")
      .length >= 3,
  );
});

test("original v2 executor deterministically rejects the changed rendering before access SQL", async () => {
  const f = fixture();
  f.setPathSensitive();
  const { executorSha256, executorRevision, ...a } = f.approval;
  assert.ok(executorSha256);
  assert.equal(executorRevision, 3);
  a.baselineSha256 = hashEvidence({ stable: false });
  await assert.rejects(
    originalExecute(f.c, a, f.input),
    (e) => e instanceof SecurityExecutionError && e.outcome === "ROLLED_BACK",
  );
  assert.ok(f.calls.some((s) => s.startsWith("LOCK TABLE")));
  assert.equal(f.calls.filter((s) => s.includes("DO $guard$")).length, 0);
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 0);
});

test("SQLSTATE and trusted object survive; hostile details, messages, metadata and values never do", async () => {
  const f = fixture(),
    secret = "postgres://owner:PRIVATE_PASSWORD@host/db?token=PRIVATE_TOKEN";
  const error = Object.assign(new Error(secret), {
    code: "42501",
    schema: "unitrally_security",
    table: "context_keys",
    detail: secret,
    hint: secret,
    where: secret,
    query: secret,
    parameters: [secret],
    constraint: secret,
  });
  f.inject(error);
  await assert.rejects(executeF(f.c, f.approval, f.input), (e) => {
    assert.ok(e instanceof F2DiagnosticError);
    assert.equal(e.outcome, "ROLLED_BACK");
    assert.equal(e.diagnostic.stage, "access-sql");
    assert.equal(e.diagnostic.sqlstate, "42501");
    assert.equal(e.diagnostic.object, "unitrally_security.context_keys");
    assert.doesNotMatch(JSON.stringify(e), /PRIVATE_|postgres:/);
    assert.equal(Object.hasOwn(e, "cause"), false);
    return true;
  });
  assert.equal(
    (await reconcileF(f.c, f.approval)).status,
    "MATCHING_NOLOGIN_INSTALLATION",
  );
  assert.equal(f.calls.filter((s) => s.includes("DO $guard$")).length, 1);
  for (const field of [
    "message",
    "schema",
    "table",
    "constraint",
    "where",
    "detail",
    "hint",
    "stack",
    "cause",
  ]) {
    const sanitized = sanitizeFailure({ [field]: secret }, "bootstrap", 7);
    assert.doesNotMatch(JSON.stringify(sanitized), /PRIVATE_|postgres:/);
  }
});

test("failed precommit assertion remains visible and never commits", async () => {
  const f = fixture();
  f.setPostFail();
  await assert.rejects(
    executeF(f.c, f.approval, f.input),
    (e) =>
      e instanceof F2DiagnosticError &&
      e.outcome === "ROLLED_BACK" &&
      e.diagnostic.stage === "precommit-postconditions" &&
      e.diagnostic.message === "Security postconditions mismatch",
  );
  assert.equal(f.calls.filter((s) => s === "COMMIT").length, 0);
});

test("failed rollback is UNKNOWN; fresh reconciliation runs once without write retry", async () => {
  const f = fixture();
  f.inject({ code: "08006", message: "PRIVATE" });
  f.failRollback();
  await assert.rejects(
    executeF(f.c, f.approval, f.input),
    (e) => e instanceof F2DiagnosticError && e.outcome === "UNKNOWN",
  );
  let opened = 0,
    closed = 0;
  const result = await reconcileFailure(async () => {
    opened++;
    return {
      reconcile: async () => ({ status: "MATCHING_NOLOGIN_INSTALLATION" }),
      close: async () => {
        closed++;
      },
    };
  });
  assert.equal(result.status, "VERIFIED");
  assert.equal(opened, 1);
  assert.equal(closed, 1);
  const failed = await reconcileFailure(async () => {
    throw Object.assign(new Error("PRIVATE"), { code: "08006" });
  });
  assert.equal(failed.status, "FAILED");
  assert.doesNotMatch(JSON.stringify(failed), /PRIVATE/);
  assert.equal(f.calls.filter((s) => s.includes("DO $guard$")).length, 1);
});

test("old approval cannot authorize the new executor overlay", async () => {
  const f = fixture();
  const { executorSha256, executorRevision, ...old } = f.approval;
  assert.ok(executorSha256);
  assert.equal(executorRevision, 3);
  await assert.rejects(executeF(f.c, old, f.input));
  assert.equal(f.calls.length, 0);
});

test("read-only reconciliation preserves its original PostgreSQL error if rollback also fails", async () => {
  const f = fixture();
  const client = {
    query: async (s: string) => {
      if (s.startsWith("SELECT rolname"))
        throw Object.assign(new Error("PRIVATE"), { code: "42501" });
      if (s === "ROLLBACK") throw Error("cleanup should not hide original");
      return f.c.query(s);
    },
  };
  const result = await reconcileFailure(async () => ({
    reconcile: () => reconcileF(client, f.approval),
    close: async () => {},
  }));
  assert.equal(result.status, "FAILED");
  if (result.status === "FAILED")
    assert.equal(result.diagnostic.sqlstate, "42501");
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|cleanup should/);
});
