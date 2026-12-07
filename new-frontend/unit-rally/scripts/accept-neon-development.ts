/** Opt-in real Neon acceptance. Never called by npm test/CI. No fixture fallback. */
import { readFileSync, lstatSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { z } from "zod";
import { checkMilestoneF } from "./check-milestone-f";
import { readConnectionOptions } from "../src/lib/db/environment";
import { assertTransport } from "../src/lib/db/security";
import {
  hashEvidence,
  stableEvidence,
  verifyFServiceState,
} from "./lib/milestone-f-execution";
const scenarios = [
  "login/logout",
  "persistent hierarchy",
  "normalized uniqueness",
  "scoped invitations",
  "revocation",
  "cross-company denial",
  "dashboard counts",
  "atomic audit evidence",
  "distinct Neon backend race",
  "separate desktop/mobile browser persistence",
];
async function main() {
  const pkg = checkMilestoneF(),
    args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--check") {
    console.log(
      JSON.stringify({
        packageSha256: pkg.packageSha256,
        scenarios,
        executed: false,
        embeddedFallback: false,
      }),
    );
    return;
  }
  if (
    args.length !== 5 ||
    !["--run", "--prepare-role"].includes(args[0] ?? "") ||
    args[1] !== "--approval-file" ||
    args[3] !== "--private-file"
  )
    throw new Error();
  const read = (name: string) => {
    const p = resolve(name);
    if (
      !p.startsWith(resolve(".unitrally") + sep) ||
      lstatSync(p).isSymbolicLink() ||
      lstatSync(p).size > 32768
    )
      throw new Error();
    return JSON.parse(readFileSync(p, "utf8")) as unknown;
  };
  const a = z
    .object({
      status: z.literal("APPROVED"),
      scope: z.literal("F2_V2_SYNTHETIC_ACCEPTANCE_ONLY"),
      reference: z.string().min(1),
      packageSha256: z.literal(pkg.packageSha256),
      baselineSha256: z.string().regex(/^[a-f0-9]{64}$/),
      expiresAt: z.iso.datetime(),
    })
    .strict()
    .parse(read(args[2]!));
  if (
    Date.parse(a.expiresAt) <= Date.now() ||
    Date.parse(a.expiresAt) > Date.now() + 3600000
  )
    throw new Error();
  const fixture = read(args[4]!);
  process.loadEnvFile(".env.operator.local");
  const o = readConnectionOptions(process.env, "migration");
  if (o.user !== "neondb_owner") throw new Error();
  delete process.env.DATABASE_URL_DIRECT;
  process.loadEnvFile(".env.local");
  delete process.env.DATABASE_URL_DIRECT; // Operator URL never enters service factories.
  const c = new Client({
    ...o,
    ...(args[0] === "--run"
      ? { options: "-c default_transaction_read_only=on" }
      : {}),
    connectionTimeoutMillis: 15000,
    statement_timeout: 15000,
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
      o.channelBindingRequired,
      selected,
    );
    const marker = (
      await c.query(
        "SELECT content_sha256 FROM drizzle.security_activation_batches WHERE package_id='PHASE1_MILESTONE_F2_V2_DEVELOPMENT'",
      )
    ).rows;
    if (marker.length !== 1 || marker[0]?.content_sha256 !== pkg.packageSha256)
      throw new Error();
    await verifyFServiceState(c, a.expiresAt);
    const evidence = (await c.query(stableEvidence)).rows;
    if (
      evidence.length !== 1 ||
      hashEvidence(evidence[0]?.evidence) !== a.baselineSha256
    )
      throw new Error();
    if (args[0] === "--prepare-role") {
      const scope = z
        .object({ companyId: z.uuid(), managerRoleId: z.uuid() })
        .passthrough()
        .parse(fixture);
      const { createSyntheticManagerRole } =
        await import("./lib/f-synthetic-role");
      console.log(
        JSON.stringify(
          await createSyntheticManagerRole(
            c,
            scope.companyId,
            scope.managerRoleId,
          ),
        ),
      );
      return;
    }
    const { runNeonAcceptance } = await import("./lib/neon-acceptance");
    console.log(JSON.stringify(await runNeonAcceptance(fixture, c)));
  } finally {
    await c.end().catch(() => {});
  }
}
main().catch(() => {
  console.error(
    "STOP: Neon acceptance failed or is not authorized/configured. No retries or fixture fallback. Retain state and reconcile read-only; details suppressed.",
  );
  process.exitCode = 1;
});
