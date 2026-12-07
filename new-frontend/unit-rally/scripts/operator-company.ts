/** Restricted operator CLI. No public registration route. Inactive until the
 * separately reviewed application/security activation interlock is replaced. */
import { z } from "zod";
import { getAuth } from "../src/server/auth/runtime";
import { resolvePrincipal } from "../src/server/auth/session-contract";
import { readActivationConfiguration } from "../src/server/auth/activation-configuration";
import { createDatabaseInfrastructure } from "../src/lib/db/client";
import { prepareCompany } from "../src/server/auth/company-operations";
const inputSchema = z
  .object({
    sessionCookie: z.string().min(1).max(4096),
    companyId: z.uuid(),
    requestId: z.uuid(),
    email: z.email(),
    name: z.string().trim().min(1).max(200),
    recipeId: z.uuid(),
    capabilityDigest: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.iso.datetime(),
    kind: z.enum(["create", "recovery"]),
    reasonRef: z.string().min(1).max(200),
  })
  .strict();
async function main() {
  const mode = process.argv[2];
  if (mode === "--help" && process.argv.length === 3) {
    console.log(
      "operator-company --check | --prepare. JSON from private stdin; never put cookies/capabilities in arguments. --prepare is currently inactive.",
    );
    return;
  }
  if (
    process.argv.length !== 3 ||
    !["--check", "--prepare"].includes(mode ?? "")
  )
    throw new Error();
  // Stop BEFORE environment loading, input secrets or connection construction.
  const auth = mode === "--prepare" ? getAuth() : null;
  if (mode === "--prepare" && !auth) {
    console.error(
      "STOP: operator provisioning is inactive. No credentials loaded or database operation attempted.",
    );
    process.exitCode = 1;
    return;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    const data = Buffer.from(chunk);
    bytes += data.length;
    if (bytes > 16384) throw new Error();
    chunks.push(data);
  }
  const input = inputSchema.parse(
    JSON.parse(Buffer.concat(chunks).toString("utf8")),
  );
  if (mode === "--check") {
    console.log(
      "Intent shape valid; operator approval, target and recipe NOT verified. No environment/database access.",
    );
    return;
  }
  process.loadEnvFile(".env.local");
  const configuration = readActivationConfiguration(process.env);
  const operator = await resolvePrincipal(
    auth!.api.getSession,
    new Headers({ cookie: input.sessionCookie }),
  );
  const infrastructure = createDatabaseInfrastructure();
  try {
    const connection = infrastructure.securityConnection(configuration.context),
      verify = connection.verify;
    connection.verify = async (client) => {
      await verify(client);
      const rows = (
        await client.query(
          "SELECT current_database() AS db,current_setting('neon.project_id',true) AS project,current_setting('neon.branch_id',true) AS branch",
        )
      ).rows;
      if (
        rows.length !== 1 ||
        rows[0]?.db !== "neondb" ||
        rows[0]?.project !== "damp-sun-42828904" ||
        rows[0]?.branch !== "br-solitary-dawn-b400xlnv"
      )
        throw new Error("Target mismatch");
    };
    await prepareCompany(connection, operator, {
      ...input,
      expiresAt: new Date(input.expiresAt),
    });
    console.log(
      "Provisioning intent staged. No identity or company activated; invitation delivery is a separate operation.",
    );
  } finally {
    await infrastructure.close();
  }
}
main().catch(() => {
  console.error(
    "STOP: operator operation unavailable. No automatic retry; reconcile any uncertain commit. Sensitive details suppressed.",
  );
  process.exitCode = 1;
});
