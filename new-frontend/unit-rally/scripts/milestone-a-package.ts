/** Offline package checker/compiler. No env loading, network, pg client or execution CLI. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { activationPlan } from "./check-security-activation";
const root = new URL("../", import.meta.url);
const expected = [
  "milestone2-security-candidate.sql",
  "milestone2b-invitation-candidate.sql",
  "milestone-a-onboarding-candidate.sql",
  "milestone-a-tracking-candidate.sql",
];
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function milestoneAPlan() {
  const baseline = activationPlan();
  const manifest = JSON.parse(
    readFileSync(
      new URL("docs/02-management/security/milestone-a-package.json", root),
      "utf8",
    ),
  ) as { status: string; files: { name: string; sha256: string }[] };
  if (
    manifest.status !== "PROPOSED_NOT_APPROVED" ||
    manifest.files.length !== expected.length
  )
    throw new Error("Unexpected package");
  const files = manifest.files.map((entry, index) => {
    if (entry.name !== expected[index])
      throw new Error("Unexpected migration order");
    const sql = readFileSync(
      new URL("docs/02-management/security/" + entry.name, root),
      "utf8",
    );
    if (
      hash(sql) !== entry.sha256 ||
      (sql.match(/^BEGIN;$/gm)?.length ?? 0) !== 1 ||
      (sql.match(/^COMMIT;$/gm)?.length ?? 0) !== 1
    )
      throw new Error("Candidate hash/transaction mismatch");
    return { ...entry, sql };
  });
  const bundleHash = hash(files.map((file) => file.sha256).join("\n"));
  return {
    status: manifest.status,
    target: baseline.target,
    files,
    bundleHash,
    executionSupported: false as const,
  };
}
/** Merge reviewed transaction bodies without weakening their guards. The final
 * outer COMMIT follows ALL postconditions/history. Never concatenate arbitrary SQL. */
export function compileMilestoneA() {
  const plan = milestoneAPlan();
  const bodies = plan.files.map(
    (file, index) =>
      (index === 2
        ? "SELECT set_config('unitrally.activation_package','MILESTONE_A_NOLOGIN',true);\n"
        : "") +
      file.sql.replace(/^BEGIN;\r?\n/m, "").replace(/^COMMIT;\r?\n?/m, ""),
  );
  return {
    plan,
    sql:
      "BEGIN ISOLATION LEVEL READ COMMITTED;\nSET LOCAL search_path=pg_catalog,pg_temp;\nSELECT set_config('unitrally.activation_package','M2B_PREPARE_NOLOGIN',true);\nSELECT set_config('unitrally.approved_bundle_sha256','" +
      plan.bundleHash +
      "',true);\n" +
      bodies.join("\n"),
  };
  // COMMIT is deliberately NOT emitted: a reviewed executor must verify postconditions
  // on the same transaction and compare provider defaults before the single commit.
}
if (
  process.argv[1]?.replaceAll("\\", "/").endsWith("/milestone-a-package.ts")
) {
  try {
    if (
      process.argv.length > 3 ||
      !["--check", "--plan"].includes(process.argv[2] ?? "--check")
    )
      throw new Error("No execution interface");
    const plan = milestoneAPlan();
    console.log(
      JSON.stringify(
        {
          ...plan,
          files: plan.files.map(({ name, sha256 }) => ({ name, sha256 })),
        },
        null,
        2,
      ),
    );
  } catch {
    console.error(
      "STOP: offline Milestone A package validation failed. No database connection or execution attempted.",
    );
    process.exitCode = 1;
  }
}
