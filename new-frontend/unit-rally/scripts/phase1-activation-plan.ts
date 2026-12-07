/** Offline consolidation only: no environment, driver, credentials or execution CLI. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { compileMilestoneA } from "./milestone-a-package";

const root = new URL("../docs/02-management/security/", import.meta.url);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const entry = z
  .object({ name: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
const manifestSchema = z
  .object({
    status: z.literal("PROPOSED_NOT_APPROVED"),
    file: z.string(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    prerequisites: z.array(entry),
  })
  .strict();

export function phase1ActivationPlan() {
  const a = compileMilestoneA();
  const files = [...a.plan.files];
  for (const [manifestName, sqlName] of [
    ["milestone-b-package.json", "milestone-b-buildings-candidate.sql"],
    ["milestone-c-package.json", "milestone-c-staff-candidate.sql"],
    ["phase1-worker-package.json", "phase1-worker-candidate.sql"],
  ] as const) {
    const manifest = manifestSchema.parse(
      JSON.parse(readFileSync(new URL(manifestName, root), "utf8")),
    );
    if (
      manifest.file !== sqlName ||
      manifest.prerequisites.length !== files.length ||
      manifest.prerequisites.some(
        (p, i) => p.name !== files[i]?.name || p.sha256 !== files[i]?.sha256,
      )
    )
      throw new Error("Activation prerequisite/order mismatch");
    const sql = readFileSync(new URL(sqlName, root), "utf8");
    if (
      digest(sql) !== manifest.sha256 ||
      (sql.match(/^BEGIN;$/gm)?.length ?? 0) !== 1 ||
      (sql.match(/^COMMIT;$/gm)?.length ?? 0) !== 1
    )
      throw new Error("Activation candidate mismatch");
    files.push({ name: sqlName, sha256: manifest.sha256, sql });
  }
  const bundleHash = digest(
    files.map((f) => `${f.name}:${f.sha256}`).join("\n"),
  );
  return {
    status: "PROPOSED_NOT_APPROVED" as const,
    target: a.plan.target,
    files,
    bundleHash,
    executionSupported: false as const,
  };
}

/** New assembly of existing pinned candidates, NOT authorization to execute them.
 * The operator must run independent postconditions before its one final COMMIT.
 * Supports only the untouched foundation baseline; partial A/B/C installs stop. */
export function compilePhase1Activation() {
  const plan = phase1ActivationPlan();
  const b = plan.files[4],
    c = plan.files[5],
    e = plan.files[6];
  if (!b || !c || !e) throw new Error("Missing activation candidate");
  let sql = compileMilestoneA().sql;
  for (const [file, flag] of [
    [b, "MILESTONE_B_REVIEWED"],
    [c, "MILESTONE_C_REVIEWED"],
    [e, "MILESTONE_E_REVIEWED"],
  ] as const) {
    sql +=
      `\nSELECT set_config('unitrally.activation_package','${flag}',true);\n` +
      file.sql.replace(/^BEGIN;\r?\n/m, "").replace(/^COMMIT;\r?\n?/m, "");
  }
  // Reuse A's private tracking table. No duplicate Drizzle journal entries or new
  // schema: these rows must roll back with the entire assembled package.
  for (const [id, hash] of [
    ["PHASE1_MILESTONE_B", b.sha256],
    ["PHASE1_MILESTONE_C", c.sha256],
    ["PHASE1_FINAL_ACTIVATION", plan.bundleHash],
    ["PHASE1_MILESTONE_E_WORKER", e.sha256],
  ]) {
    sql += `\nINSERT INTO drizzle.security_activation_batches(package_id,content_sha256,target,foundation_hashes)
SELECT '${id}','${hash}',target,foundation_hashes FROM drizzle.security_activation_batches WHERE package_id='PHASE1_MILESTONE_A';\n`;
  }
  return { plan, sql }; // Deliberately no COMMIT and no remotely enabled executor.
}

if (
  process.argv[1]?.replaceAll("\\", "/").endsWith("/phase1-activation-plan.ts")
) {
  try {
    if (
      process.argv.length > 3 ||
      !["--check", "--plan"].includes(process.argv[2] ?? "--check")
    )
      throw new Error("Execution is not supported");
    const { sql, plan } = compilePhase1Activation();
    console.log(
      JSON.stringify(
        {
          ...plan,
          files: plan.files.map(({ name, sha256 }) => ({ name, sha256 })),
          assembledSqlSha256: digest(sql),
          transaction: "ONE_BEGIN_NO_COMMIT",
          remoteWrites: false,
        },
        null,
        2,
      ),
    );
  } catch {
    console.error(
      "STOP: consolidated activation validation failed. No connection or execution attempted.",
    );
    process.exitCode = 1;
  }
}
