/** Offline review only. No env loading, driver, secret generation or execution. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { executionPackageHash, executionFiles } from "./lib/execution-package";
export const milestoneFFiles = [
  "docs/02-management/security/milestone-f2-v2-development-access-candidate.sql",
  "docs/02-management/security/milestone-f-development-access-candidate.sql",
  "docs/02-management/security/milestone-f-package.json",
  ".gitattributes",
  "src/lib/db/client.ts",
  "src/server/development/temp-authorization.ts",
  "scripts/generate-f2-v2-manifest.ts",
  "tests/database/f2-temp-policy.test.ts",
  "tests/database/milestone-f-executor.test.ts",
  "tests/fixtures/f-binding-probe.ts",
  "src/server/development/bootstrap-plan.ts",
  "src/server/development/application.ts",
  "src/server/development/configuration.ts",
  "src/server/development/database-target.ts",
  "src/server/development/approved-binding.ts",
  "src/server/development/route-adapters.ts",
  "src/server/development/inbox-http.ts",
  "src/server/development/email-sink.ts",
  "src/app/api/development/inbox/route.ts",
  "src/server/auth/database.ts",
  "src/server/auth/restricted-runtime.ts",
  "src/server/auth/runtime.ts",
  "src/server/auth/onboarding-runtime.ts",
  "src/server/buildings/runtime.ts",
  "src/server/staff/runtime.ts",
  "src/server/staff/mail-connection.ts",
  "scripts/check-milestone-f.ts",
  "scripts/execute-milestone-f.ts",
  "scripts/lib/milestone-f-execution.ts",
  "scripts/accept-neon-development.ts",
  "scripts/lib/neon-acceptance.ts",
  "scripts/lib/f-synthetic-role.ts",
  "playwright.neon.config.ts",
  "tests/neon/persistence.spec.ts",
  "src/server/auth/role-proposals.ts",
  ...executionFiles,
  "docs/02-management/security/phase1-execution-package.json",
] as const;
export function checkMilestoneF() {
  executionPackageHash();
  const bytes = readFileSync(
    new URL(
      "../docs/02-management/security/milestone-f2-v2-package.json",
      import.meta.url,
    ),
  );
  const manifest = JSON.parse(bytes.toString("utf8")) as {
    status: string;
    revision: number;
    tempPolicy: string;
    parentPackageSha256: string;
    target: { project: string; branch: string; database: string };
    files: { path: string; sha256: string }[];
  };
  if (
    manifest.revision !== 2 ||
    manifest.tempPolicy !== "F2_V2_RETAIN_PUBLIC_TEMP" ||
    manifest.parentPackageSha256 !==
      "22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8" ||
    manifest.status !== "PROPOSED_NOT_APPROVED" ||
    manifest.target.project !== "damp-sun-42828904" ||
    manifest.target.branch !== "br-solitary-dawn-b400xlnv" ||
    manifest.target.database !== "neondb" ||
    manifest.files.length !== milestoneFFiles.length
  )
    throw new Error("Unexpected Milestone F package");
  for (const [n, file] of manifest.files.entries())
    if (
      file.path !== milestoneFFiles[n] ||
      createHash("sha256")
        .update(readFileSync(new URL("../" + file.path, import.meta.url)))
        .digest("hex") !== file.sha256
    )
      throw new Error("Milestone F source drift; review required");
  for (const [path, expected] of [
    [
      "docs/02-management/security/milestone-f-package.json",
      manifest.parentPackageSha256,
    ],
    [
      "docs/02-management/security/milestone-f-development-access-candidate.sql",
      "efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5",
    ],
  ])
    if (
      createHash("sha256")
        .update(readFileSync(new URL("../" + path, import.meta.url)))
        .digest("hex") !== expected
    )
      throw new Error("Frozen parent changed");
  return {
    revision: manifest.revision,
    tempPolicy: manifest.tempPolicy,
    status: manifest.status,
    target: manifest.target,
    packageSha256: createHash("sha256").update(bytes).digest("hex"),
    accessSqlSha256: manifest.files[0]!.sha256,
    files: manifest.files.length,
    executionSupported: true,
  };
}
if (process.argv[1]?.replaceAll("\\", "/").endsWith("/check-milestone-f.ts")) {
  try {
    if (process.argv.length !== 2) throw new Error();
    console.log(JSON.stringify(checkMilestoneF()));
  } catch {
    console.error(
      "STOP: Milestone F offline package validation failed. No connection or execution.",
    );
    process.exitCode = 1;
  }
}
