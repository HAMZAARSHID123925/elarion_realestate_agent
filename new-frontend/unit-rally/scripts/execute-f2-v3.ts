/** Proposed repaired executor. Separate v3 approval required. No write retries. */
import { readFileSync, lstatSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { checkF2V3 } from "./check-f2-v3";
import { executeF3, reconcileF3, v3Approval } from "./lib/f2-v3-execution";
import {
  F2DiagnosticError,
  reconcileFailure,
  sanitizeFailure,
  type Stage,
} from "./lib/f2-v3-diagnostics";
import { readConnectionOptions } from "../src/lib/db/environment";
import { assertTransport } from "../src/lib/db/security";

function privateJson(name: string) {
  const p = resolve(name);
  if (
    !p.startsWith(resolve(".unitrally") + sep) ||
    lstatSync(p).isSymbolicLink() ||
    lstatSync(p).size > 32768
  )
    throw Error();
  return JSON.parse(readFileSync(p, "utf8")) as unknown;
}
async function main() {
  let stage: Stage = "configuration";
  let contextKey: Buffer | undefined;
  try {
    const pkg = checkF2V3(),
      args = process.argv.slice(2),
      mode = args[0];
    if (mode === "--check" && args.length === 1) {
      console.log(JSON.stringify(pkg));
      return;
    }
    const a =
      args[1] === "--approval-file" && args[2]
        ? v3Approval.parse(privateJson(args[2]))
        : undefined;
    if (mode !== "--execute" && mode !== "--reconcile") throw Error();
    if (
      mode === "--execute" &&
      (!a || args.length !== 5 || args[3] !== "--private-file" || !args[4])
    )
      throw Error();
    if (
      mode === "--reconcile" &&
      args.length !== 1 &&
      !(a && args.length === 3)
    )
      throw Error();
    if (
      a &&
      (a.executorSha256 !== pkg.executorSha256 || a.executorRevision !== 3)
    )
      throw Error("Invalid approval or lease");
    const secret =
      mode === "--execute"
        ? z
            .object({
              contextKey: z.string().regex(/^[a-f0-9]{64}$/),
              operatorPasswordHash: z.string(),
              verifiers: z
                .object({
                  runtime: z.string(),
                  auth: z.string(),
                  mail: z.string(),
                })
                .strict(),
            })
            .strict()
            .parse(privateJson(args[4]!))
        : undefined;
    const input =
      secret && a
        ? {
            ...secret,
            contextKey: Buffer.from(secret.contextKey, "hex"),
            expiresAt: new Date(a.expiresAt),
          }
        : undefined;
    contextKey = input?.contextKey;
    // Never read ordinary .env.local; no elevated fallback for service code.
    process.loadEnvFile(".env.operator.local");
    const options = readConnectionOptions(process.env, "migration");
    if (
      options.user !== "neondb_owner" ||
      options.database !== pkg.target.database
    )
      throw Error("Target mismatch");
    async function open(readOnly: boolean) {
      const c = new Client({
        ...options,
        connectionTimeoutMillis: 15000,
        statement_timeout: 30000,
        application_name: "unitrally-f2-v3-operator",
        ...(readOnly ? { options: "-c default_transaction_read_only=on" } : {}),
      });
      let selected: string | undefined;
      const channel = c.connection as typeof c.connection & {
        sendSASLInitialResponseMessage(m: string, r: string): void;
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
        return c;
      } catch (error) {
        await c.end().catch(() => {});
        throw error;
      }
    }
    let c: Client | undefined;
    try {
      stage = "connection";
      c = await open(mode === "--reconcile");
      if (!input) {
        stage = "reconciliation";
        console.log(JSON.stringify(await reconcileF3(c, a)));
        return;
      }
      try {
        console.log(JSON.stringify(await executeF3(c, a, input)));
      } catch (error) {
        // Close failed transport before NEW read-only connection. No retry path exists.
        await c.end().catch(() => {});
        c = undefined;
        const reconciliation = await reconcileFailure(async () => {
          const fresh = await open(true);
          return {
            reconcile: () => reconcileF3(fresh, a),
            close: () => fresh.end(),
          };
        });
        console.error(
          JSON.stringify({
            status: "STOP",
            outcome:
              error instanceof F2DiagnosticError
                ? error.outcome
                : "NOT_STARTED",
            diagnostic:
              error instanceof F2DiagnosticError
                ? error.diagnostic
                : sanitizeFailure(error, stage),
            reconciliation,
            retry: false,
          }),
        );
        process.exitCode = 1;
      }
    } finally {
      input?.contextKey.fill(0);
      await c?.end().catch(() => {});
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        status: "STOP",
        outcome: "NOT_STARTED_OR_RECONCILIATION_FAILED",
        diagnostic: sanitizeFailure(error, stage),
        reconciliation: { status: "NOT_RUN" },
        retry: false,
      }),
    );
    process.exitCode = 1;
  } finally {
    contextKey?.fill(0);
  }
}
void main();
