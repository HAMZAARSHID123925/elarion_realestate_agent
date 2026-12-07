import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
export const executionFiles = [
  "scripts/execute-activation.ts",
  "scripts/lib/execution-package.ts",
  "scripts/lib/phase1-activation-execution.ts",
  "scripts/phase1-activation-plan.ts",
  "scripts/milestone-a-package.ts",
  "scripts/check-security-activation.ts",
  "scripts/lib/phase1-migration-package.ts",
  "scripts/lib/function-security.ts",
  "scripts/lib/milestone-a-execution.ts",
  "src/lib/db/environment.ts",
  "src/lib/db/security.ts",
  "src/server/auth/environment.ts",
] as const;
export function executionPackageHash() {
  const root = new URL("../../", import.meta.url),
    bytes = readFileSync(
      new URL(
        "docs/02-management/security/phase1-execution-package.json",
        root,
      ),
    );
  const data = z
    .object({
      status: z.literal("PROPOSED_NOT_APPROVED"),
      files: z.array(
        z
          .object({
            path: z.string(),
            sha256: z.string().regex(/^[a-f0-9]{64}$/),
          })
          .strict(),
      ),
    })
    .strict()
    .parse(JSON.parse(bytes.toString("utf8")));
  if (
    data.files.length !== executionFiles.length ||
    data.files.some(
      (file, i) =>
        file.path !== executionFiles[i] ||
        createHash("sha256")
          .update(readFileSync(new URL(file.path, root)))
          .digest("hex") !== file.sha256,
    )
  )
    throw new Error("Execution implementation hash mismatch");
  return createHash("sha256").update(bytes).digest("hex");
}
