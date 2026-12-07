/** Operator-only entry point. Never invoked by app/CI; --execute requires separate
 * explicit human approval and a matching non-secret approval record. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { compilePhase1Activation } from "./phase1-activation-plan";
import { executionPackageHash } from "./lib/execution-package";
import { readConnectionOptions } from "../src/lib/db/environment";
import { assertTransport } from "../src/lib/db/security";
import {
  executePhase1Activation,
  reconcileActivation,
} from "./lib/phase1-activation-execution";
const approvalSchema = z
  .object({
    status: z.literal("APPROVED"),
    bundleHash: z.string().regex(/^[a-f0-9]{64}$/),
    sqlHash: z.string().regex(/^[a-f0-9]{64}$/),
    baseline: z.literal(
      "ac8824ebcbfdd831ff9dfd54acb8ff03209dab9ea2b5d7e4fbb54e0f713edb83",
    ),
    operatorHash: z.string().regex(/^[a-f0-9]{64}$/),
    reference: z.string().trim().min(1).max(500),
    approvedAt: z.string().datetime({ offset: true }),
  })
  .strict();
async function main() {
  const operatorHash = executionPackageHash();
  const mode = process.argv[2],
    { plan, sql } = compilePhase1Activation();
  if (mode === "--check" && process.argv.length === 3) {
    console.log("Exact activation package valid. No connection attempted.");
    return;
  }
  if (!["--execute", "--reconcile"].includes(mode ?? "")) throw new Error();
  let approval: z.infer<typeof approvalSchema> | undefined;
  if (mode === "--execute") {
    if (
      process.argv.length !== 5 ||
      process.argv[3] !== "--approval-file" ||
      !process.argv[4]
    )
      throw new Error();
    approval = approvalSchema.parse(
      JSON.parse(readFileSync(process.argv[4], "utf8")),
    );
    if (approval.operatorHash !== operatorHash) throw new Error();
    if (
      approval.bundleHash !== plan.bundleHash ||
      approval.sqlHash !== createHash("sha256").update(sql).digest("hex")
    )
      throw new Error();
  } else if (process.argv.length !== 3) throw new Error();
  process.loadEnvFile(".env.local");
  const options = readConnectionOptions(process.env, "migration");
  if (
    options.user !== plan.target.operator ||
    options.database !== plan.target.database
  )
    throw new Error();
  const c = new Client({
    ...options,
    connectionTimeoutMillis: 15000,
    statement_timeout: 30000,
    application_name: "unitrally-reviewed-activation",
    ...(mode === "--reconcile"
      ? { options: "-c default_transaction_read_only=on" }
      : {}),
  });
  let selected: string | undefined;
  const channel = c.connection as typeof c.connection & {
    sendSASLInitialResponseMessage(mechanism: string, response: string): void;
  };
  const send = channel.sendSASLInitialResponseMessage.bind(channel);
  channel.sendSASLInitialResponseMessage = (mechanism, response) => {
    selected = mechanism;
    return send(mechanism, response);
  };
  try {
    await c.connect();
    assertTransport(
      (c.connection.stream as TLSSocket).authorized === true,
      options.channelBindingRequired,
      selected,
    );
    console.log(
      JSON.stringify(
        approval
          ? await executePhase1Activation(c, approval)
          : await reconcileActivation(c),
      ),
    );
  } finally {
    await c.end().catch(() => {});
  }
}
main().catch((error) => {
  const outcome = (error as { outcome?: unknown }).outcome;
  console.error(
    "STOP: activation command failed" +
      (["UNKNOWN", "ROLLED_BACK", "NOT_STARTED"].includes(String(outcome))
        ? " [" + outcome + "]"
        : "") +
      ". No retry; reconcile read-only. Details suppressed.",
  );
  process.exitCode = 1;
});
