import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import {
  milestoneAPlan,
  compileMilestoneA,
} from "../../scripts/milestone-a-package";
import {
  executeMilestoneA,
  SecurityExecutionError,
} from "../../scripts/lib/milestone-a-execution";

test("consolidated compiler retains all guards, has one BEGIN and no premature COMMIT/TEMP/login", () => {
  const { plan, sql } = compileMilestoneA();
  assert.equal(plan.executionSupported, false);
  assert.equal((sql.match(/^BEGIN ISOLATION/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;/gm) ?? []).length, 0);
  assert.equal((sql.match(/DO \$gate\$/g) ?? []).length, 4);
  assert.doesNotMatch(
    sql,
    /REVOKE TEMPORARY|ALTER ROLE \w+ LOGIN|PASSWORD\s+'/i,
  );
});
test("execution core refuses wrong approval/target before DDL and treats lost COMMIT as uncertain", async () => {
  const plan = milestoneAPlan(),
    approval = {
      bundleHash: plan.bundleHash,
      reference: "SYNTHETIC-OFFLINE-APPROVAL",
      approvedAt: new Date().toISOString(),
    };
  let calls = 0;
  await assert.rejects(
    executeMilestoneA(
      {
        query: async () => {
          calls++;
          return { rows: [] };
        },
      },
      { ...approval, bundleHash: "wrong" },
    ),
    (e) => e instanceof SecurityExecutionError && e.outcome === "NOT_STARTED",
  );
  assert.equal(calls, 0);
  await assert.rejects(
    executeMilestoneA(
      {
        query: async () => {
          calls++;
          return { rows: [] };
        },
      },
      approval,
    ),
    (e) => e instanceof SecurityExecutionError && e.outcome === "NOT_STARTED",
  );
  assert.equal(calls, 1);
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes("session_operator"))
        return {
          rows: [
            {
              ...plan.target,
              session_operator: plan.target.operator,
              version: 180006,
            },
          ],
        };
      if (sql.includes(" AS snapshot"))
        return { rows: [{ snapshot: { synthetic: "provider" } }] };
      if (sql.includes(" AS forced_tables"))
        return {
          rows: [
            {
              forced_tables: 29,
              restricted_roles: 5,
              public_policies: 0,
              security_functions: 16,
              bundle_hash: plan.bundleHash,
            },
          ],
        };
      if (sql === "COMMIT") throw new Error("Synthetic lost acknowledgement");
      return { rows: [] };
    },
  };
  await assert.rejects(
    executeMilestoneA(client, approval),
    (e) => e instanceof SecurityExecutionError && e.outcome === "UNKNOWN",
  );
  assert.equal(statements.filter((s) => s === "COMMIT").length, 1);
  assert.equal(statements.at(-1), "ROLLBACK");
});
test("actual consolidated SQL and custom tracking commit together in isolated PostgreSQL; applied foundation hashes stay unchanged", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    const foundation = loadPackage(),
      plan = milestoneAPlan();
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner; CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(hash text,created_at bigint)",
    );
    for (const m of foundation.migrations) {
      await db.exec(m.sql);
      await db.query("INSERT INTO drizzle.__drizzle_migrations VALUES($1,$2)", [
        m.sha256,
        m.when,
      ]);
    }
    await db.query(
      "SELECT set_config('neon.project_id',$1,false),set_config('neon.branch_id',$2,false)",
      [plan.target.project, plan.target.branch],
    );
    const client = {
      query: async (sql: string, values?: unknown[]) => {
        // Only provider identity/default gate differs in this EMBEDDED fixture. The
        // compiler still retains exact Neon guards; this is not a live preflight claim.
        if (sql.includes("session_operator"))
          return {
            rows: [
              {
                ...plan.target,
                session_operator: plan.target.operator,
                version: 180006,
              },
            ],
          };
        if (sql.startsWith("BEGIN ISOLATION")) {
          await db.exec(
            sql
              .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/g, "")
              .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
          );
          return { rows: [] };
        }
        return {
          rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
        };
      },
    };
    const result = await executeMilestoneA(client, {
      bundleHash: plan.bundleHash,
      reference: "SYNTHETIC-OFFLINE-APPROVAL",
      approvedAt: new Date().toISOString(),
    });
    assert.equal(result.status, "COMMITTED");
    assert.equal(
      (
        await db.query<{ hash: string }>(
          "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
        )
      ).rows
        .map((r) => r.hash)
        .join(","),
      foundation.migrations.map((m) => m.sha256).join(","),
    );
    assert.equal(
      (await db.query("SELECT * FROM drizzle.security_activation_batches")).rows
        .length,
      1,
    );
    await assert.rejects(
      executeMilestoneA(client, {
        bundleHash: plan.bundleHash,
        reference: "SYNTHETIC-RETRY",
        approvedAt: new Date().toISOString(),
      }),
    );
    assert.equal(
      (await db.query("SELECT * FROM drizzle.security_activation_batches")).rows
        .length,
      1,
    );
  } finally {
    await db.close();
  }
});
