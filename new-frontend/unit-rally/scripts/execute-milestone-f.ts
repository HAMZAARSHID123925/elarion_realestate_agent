/** Operator-only. Execution requires separate human approval; this task does not
 * grant it. No key/password generation, seeds, application binding or retries. */
import { readFileSync, lstatSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { checkMilestoneF } from "./check-milestone-f";
import { executeF, fApproval, reconcileF } from "./lib/milestone-f-execution";
import { readConnectionOptions } from "../src/lib/db/environment";
import { assertTransport } from "../src/lib/db/security";

function privateJson(path: string) {
  const p = resolve(path),
    root = resolve(".unitrally") + sep;
  if (
    !p.startsWith(root) ||
    lstatSync(p).isSymbolicLink() ||
    lstatSync(p).size > 32768
  )
    throw new Error();
  return JSON.parse(readFileSync(p, "utf8")) as unknown;
}
async function main() {
  const pkg = checkMilestoneF(),
    args = process.argv.slice(2),
    mode = args[0];
  if (mode === "--check" && args.length === 1) {
    console.log(JSON.stringify(pkg));
    return;
  }
  let approval;
  if (args[1] === "--approval-file" && args[2])
    approval = fApproval.parse(privateJson(args[2]));
  let input;
  if (mode === "--execute") {
    if (
      !approval ||
      args.length !== 5 ||
      args[3] !== "--private-file" ||
      !args[4]
    )
      throw new Error();
    const secret = z
      .object({
        contextKey: z.string().regex(/^[a-f0-9]{64}$/),
        operatorPasswordHash: z.string(),
        verifiers: z
          .object({ runtime: z.string(), auth: z.string(), mail: z.string() })
          .strict(),
      })
      .strict()
      .parse(privateJson(args[4]));
    input = {
      ...secret,
      contextKey: Buffer.from(secret.contextKey, "hex"),
      expiresAt: new Date(approval.expiresAt),
    };
  } else if (
    mode !== "--reconcile" ||
    (args.length !== 1 && !(approval && args.length === 3))
  )
    throw new Error();
  // Dedicated operator environment only; never load .env.local (runtime process).
  process.loadEnvFile(".env.operator.local");
  const options = readConnectionOptions(process.env, "migration");
  if (
    options.user !== "neondb_owner" ||
    options.database !== pkg.target.database
  )
    throw new Error();
  const c = new Client({
    ...options,
    connectionTimeoutMillis: 15000,
    statement_timeout: 30000,
    application_name: "unitrally-milestone-f-operator",
    ...(mode === "--reconcile"
      ? { options: "-c default_transaction_read_only=on" }
      : {}),
  });
  let selected: string | undefined;
  const channel = c.connection as typeof c.connection & {
    sendSASLInitialResponseMessage(mechanism: string, response: string): void;
  };
  const send = channel.sendSASLInitialResponseMessage.bind(channel);
  channel.sendSASLInitialResponseMessage = (m, r) => {
    selected = m;
    return send(m, r);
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
        input
          ? await executeF(c, approval, input)
          : await reconcileF(c, approval),
      ),
    );
  } finally {
    input?.contextKey.fill(0);
    await c.end().catch(() => {});
  }
}
main().catch((e: unknown) => {
  const outcome =
    e && typeof e === "object" && "outcome" in e
      ? String(e.outcome)
      : "NOT_STARTED_OR_RECONCILIATION_FAILED";
  console.error(
    "STOP: Milestone F " +
      outcome +
      ". Details suppressed. Reconcile on a new connection; never retry automatically.",
  );
  process.exitCode = 1;
});
