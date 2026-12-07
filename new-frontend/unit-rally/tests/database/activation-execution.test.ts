import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import {
  executePhase1Activation,
  reconcileActivation,
} from "../../scripts/lib/phase1-activation-execution";
import { SecurityExecutionError } from "../../scripts/lib/milestone-a-execution";

test("real combined executor verifies before commit; lost acknowledgement reconciles read-only without retry", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  const baseline = JSON.parse(
    readFileSync(
      new URL("../fixtures/neon-catalog-baseline.json", import.meta.url),
      "utf8",
    ),
  );
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner; CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(hash text,created_at bigint)",
    );
    for (const m of loadPackage().migrations) {
      await db.exec(m.sql);
      await db.query("INSERT INTO drizzle.__drizzle_migrations VALUES($1,$2)", [
        m.sha256,
        m.when,
      ]);
    }
    const { plan, sql } = compilePhase1Activation();
    let lost = true,
      commits = 0;
    await db.query(
      "SELECT set_config('neon.project_id',$1,false),set_config('neon.branch_id',$2,false)",
      [plan.target.project, plan.target.branch],
    );
    const client = {
      query: async (text: string, values?: unknown[]) => {
        // Substitute ONLY Neon identity/provider baseline metadata in this embedded
        // backend. Actual inventory, data, DDL, locks, ACLs/history/postconditions run.
        if (text.includes(" AS session_operator"))
          return {
            rows: [
              {
                ...plan.target,
                session_operator: plan.target.operator,
                version: 180006,
              },
            ],
          };
        if (text.startsWith("SELECT datacl::text"))
          return { rows: baseline.databaseACL };
        if (text.startsWith("SELECT nspname,pg_get_userbyid"))
          return { rows: baseline.schemas };
        if (text.startsWith("SELECT r.rolname,coalesce"))
          return { rows: baseline.defaults };
        if (text.startsWith("SELECT r.rolname AS granted_role"))
          return { rows: baseline.memberships };
        if (text.includes("DO $gate$")) {
          await db.exec(
            text
              .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/g, "")
              .replaceAll("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
          );
          return { rows: [] };
        }
        if (text === "COMMIT") {
          commits++;
          await db.exec(text);
          if (lost) {
            lost = false;
            throw new Error("Synthetic lost COMMIT acknowledgment");
          }
          return { rows: [] };
        }
        const rows = (await db.query<Record<string, unknown>>(text, values))
          .rows;
        if (text.includes("AS history"))
          for (const row of rows[0]!.history as unknown[][])
            (row[2] as { database: string }).database = "neondb";
        return { rows };
      },
    };
    const approval = {
      bundleHash: plan.bundleHash,
      sqlHash: createHash("sha256").update(sql).digest("hex"),
      reference: "SYNTHETIC-OFFLINE-ONLY",
      baseline:
        "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83",
      approvedAt: new Date().toISOString(),
    };
    await assert.rejects(
      executePhase1Activation(client, approval),
      (e) => e instanceof SecurityExecutionError && e.outcome === "UNKNOWN",
    );
    assert.equal(commits, 1);
    assert.equal(
      (await reconcileActivation(client)).status,
      "MATCHING_INSTALLATION",
    );
    assert.equal(commits, 1);
    await assert.rejects(executePhase1Activation(client, approval));
    assert.equal(commits, 1);
  } finally {
    await db.close();
  }
});
