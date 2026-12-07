/** Offline only. Never overwrites an approved v2 artifact. */
import { readFileSync, writeFileSync } from "node:fs";
import { checkMilestoneF } from "./check-milestone-f";
import { v3Files, hash } from "./check-f2-v3";
const original = checkMilestoneF();
writeFileSync(
  new URL(
    "../docs/02-management/security/f2-v3-executor-package.json",
    import.meta.url,
  ),
  JSON.stringify(
    {
      status: "PROPOSED_NOT_APPROVED",
      revision: 3,
      parentPackageSha256: original.packageSha256,
      accessSqlSha256: original.accessSqlSha256,
      baselineSearchPath: "pg_catalog,pg_temp",
      target: original.target,
      files: v3Files.map((path) => ({
        path,
        sha256: hash(readFileSync(new URL("../" + path, import.meta.url))),
      })),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Generated unapproved v3 executor overlay; frozen v2 artifacts unchanged.",
);
