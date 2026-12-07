/** Versioned executor overlay. Original v2 manifest, SQL and all 48 sources stay immutable. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { checkMilestoneF } from "./check-milestone-f";
export const v3Files = [
  "scripts/check-f2-v3.ts",
  "scripts/generate-f2-v3-manifest.ts",
  "scripts/execute-f2-v3.ts",
  "scripts/lib/f2-v3-execution.ts",
  "scripts/lib/f2-v3-diagnostics.ts",
  "tests/database/f2-v3.test.ts",
] as const;
export const hash = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
export function checkF2V3() {
  const original = checkMilestoneF();
  if (
    original.packageSha256 !==
      "954adbaec3517fae47810fda4b5e6cf112d55794c416a4f543976cb4fc43fc61" ||
    original.accessSqlSha256 !==
      "6b19c8aa5dcfa36aa258ab097d28789de6fa31bc554aee5418d961fe6d3e5836"
  )
    throw Error("Frozen v2 package mismatch");
  const bytes = readFileSync(
    new URL(
      "../docs/02-management/security/f2-v3-executor-package.json",
      import.meta.url,
    ),
  );
  const m = JSON.parse(bytes.toString("utf8"));
  if (
    m.revision !== 3 ||
    m.status !== "PROPOSED_NOT_APPROVED" ||
    m.parentPackageSha256 !== original.packageSha256 ||
    m.accessSqlSha256 !== original.accessSqlSha256 ||
    m.baselineSearchPath !== "pg_catalog,pg_temp" ||
    JSON.stringify(m.target) !== JSON.stringify(original.target) ||
    m.files?.length !== v3Files.length
  )
    throw Error("Unexpected v3 execution package");
  for (const [i, path] of v3Files.entries())
    if (
      m.files[i]?.path !== path ||
      m.files[i]?.sha256 !==
        hash(readFileSync(new URL("../" + path, import.meta.url)))
    )
      throw Error("V3 source drift");
  return {
    ...original,
    executorRevision: 3,
    executorSha256: hash(bytes),
    baselineSearchPath: m.baselineSearchPath,
  };
}
