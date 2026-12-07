/** Prepared operator tool. This task does not run --execute or connect to Neon. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { readConnectionOptions } from "../src/lib/db/environment";
import {
  executeApprovedPackage,
  loadPackage,
  postconditions,
  preflight,
  requireApproval,
  target,
  MigrationOutcomeError,
} from "./lib/phase1-migration-package";

async function connect() {
  process.loadEnvFile(".env.local");
  const options = readConnectionOptions(process.env, "migration");
  if (options.user !== target.operator)
    throw new Error("Wrong migration operator");
  const c = new Client({
    ...options,
    options: "-c default_transaction_read_only=on",
    connectionTimeoutMillis: 15000,
    statement_timeout: 15000,
    application_name: "unitrally-reviewed-p1-migration",
  });
  let selected: string | undefined;
  const connection = c.connection as typeof c.connection & {
    sendSASLInitialResponseMessage(mechanism: string, response: string): void;
  };
  const send = connection.sendSASLInitialResponseMessage.bind(connection);
  connection.sendSASLInitialResponseMessage = (mechanism, response) => {
    selected = mechanism;
    return send(mechanism, response);
  };
  try {
    await c.connect();
    if (
      (c.connection.stream as TLSSocket).authorized !== true ||
      (options.channelBindingRequired && selected !== "SCRAM-SHA-256-PLUS")
    )
      throw new Error("TLS/channel binding verification failed");
    return c;
  } catch {
    await c.end();
    throw new Error("Connection/transport check failed; details suppressed");
  }
}
let stage = "package validation";
async function main() {
  const pkg = loadPackage();
  const [mode = "--plan", ...args] = process.argv.slice(2);
  if (mode === "--plan" && args.length === 0) {
    console.log(
      JSON.stringify(
        {
          status: "PROPOSED_NOT_APPROVED",
          target,
          batchHash: pkg.batchHash,
          migrations: pkg.migrations.map(({ tag, when, sha256 }) => ({
            tag,
            when,
            sha256,
          })),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (!["--preflight", "--reconcile", "--execute"].includes(mode))
    throw new Error("Unknown operation");
  let approval: unknown;
  let savedBaseline: unknown;
  if (mode === "--execute") {
    if (args.length !== 2 || args[0] !== "--approval" || !args[1])
      throw new Error("Explicit separate founder approval record required");
    approval = JSON.parse(readFileSync(args[1], "utf8"));
    requireApproval(approval, pkg);
  } else if (
    mode === "--reconcile" &&
    args.length === 2 &&
    args[0] === "--baseline" &&
    args[1]
  ) {
    const record = JSON.parse(readFileSync(args[1], "utf8"));
    if (
      record.batchHash !== pkg.batchHash ||
      JSON.stringify(record.target) !== JSON.stringify(target) ||
      !record.before
    )
      throw new Error("Baseline record mismatch");
    savedBaseline = record.before;
  } else if (args.length) throw new Error("Unexpected arguments");
  stage = "direct connection / read-only preflight";
  const c = await connect();
  let before: unknown;
  try {
    await c.query("BEGIN READ ONLY");
    await c.query("SET LOCAL search_path = pg_catalog, pg_temp");
    if (mode === "--reconcile") {
      const identity = (
        await c.query(
          "SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch",
        )
      ).rows;
      if (
        identity.length !== 1 ||
        identity[0].database !== target.database ||
        identity[0].operator !== target.operator ||
        identity[0].session_operator !== target.operator ||
        identity[0].project !== target.project ||
        identity[0].branch !== target.branch
      )
        throw new Error("Reconciliation target mismatch");
      const objects = (
        await c.query(
          "SELECT oid FROM pg_namespace WHERE nspname IN ('drizzle','unitrally_auth','unitrally_extensions')",
        )
      ).rows;
      if (objects.length === 0) {
        await preflight(c);
        console.log(
          "EMPTY_REVIEWED_BASELINE: no candidate objects; new approval/preflight required before retry.",
        );
      } else {
        if (savedBaseline === undefined)
          throw new Error(
            "Complete reconciliation requires --baseline evidence file",
          );
        await postconditions(c, pkg, savedBaseline);
        console.log(
          "COMPLETE_CANDIDATE_STRUCTURE_HASHES_AND_BASELINE: do not reapply.",
        );
      }
    } else before = await preflight(c);
    await c.query("ROLLBACK");
    if (mode === "--preflight") {
      console.log("READ_ONLY_PREFLIGHT_PASS: no execution authorized.");
      return;
    }
    if (mode === "--execute") {
      stage = "baseline evidence / approved transaction";
      mkdirSync(".unitrally", { recursive: true });
      const path = `.unitrally/p1-schema-${Date.now()}-${process.pid}.json`;
      writeFileSync(
        path,
        JSON.stringify({ target, batchHash: pkg.batchHash, before }, null, 2),
        { flag: "wx" },
      );
      console.log(`Non-secret preflight baseline saved to ${path}`);
      before = await executeApprovedPackage(c, pkg, approval, before);
    }
  } finally {
    await c.end();
  }
  if (mode === "--execute") {
    stage = "independent post-commit verification";
    // Separate physical connection, default read-only, independent post-commit check.
    let verifier: Client;
    try {
      verifier = await connect();
    } catch {
      throw new MigrationOutcomeError(
        "COMMIT SUCCEEDED; INDEPENDENT CONNECTION FAILED. Reconcile read-only; never retry automatically.",
      );
    }
    try {
      await verifier.query("BEGIN READ ONLY");
      await verifier.query("SET LOCAL search_path = pg_catalog, pg_temp");
      const identity = (
        await verifier.query(
          "SELECT current_database() AS database,current_user AS operator,session_user AS session_operator,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch",
        )
      ).rows[0];
      if (
        identity?.database !== target.database ||
        identity.operator !== target.operator ||
        identity.session_operator !== target.operator ||
        identity.project !== target.project ||
        identity.branch !== target.branch
      )
        throw new Error("Independent verification target mismatch");
      await postconditions(verifier, pkg, before);
      await verifier.query("ROLLBACK");
      console.log(
        "COMMITTED_AND_INDEPENDENTLY_VERIFIED: runtime/Auth remain disabled.",
      );
    } catch {
      throw new MigrationOutcomeError(
        "COMMIT SUCCEEDED; INDEPENDENT VERIFICATION FAILED. Reconcile read-only; never automatically retry.",
      );
    } finally {
      await verifier.end();
    }
  }
}
main().catch((error: unknown) => {
  // Do not print raw pg errors, query text, parameter values, URLs or stack traces.
  console.error(
    error instanceof MigrationOutcomeError
      ? error.message
      : `STOP during ${stage}: validation/database operation failed. No automatic retry; reconcile read-only.`,
  );
  process.exitCode = 1;
});
