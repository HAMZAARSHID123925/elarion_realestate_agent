/** Offline review tool ONLY. Never loads environment variables or opens a socket. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root = new URL("../", import.meta.url);
const allowed = [
  "docs/02-management/security/milestone2-security-candidate.sql",
  "docs/02-management/security/milestone2b-invitation-candidate.sql",
  "docs/02-management/security/milestone2b-temp-candidate.sql",
  "docs/02-management/security/milestone2b-login-candidate.sql",
  "docs/02-management/security/milestone2b-verification.sql",
] as const;
export function activationPlan() {
  const manifest = JSON.parse(
    readFileSync(
      new URL("docs/02-management/security/milestone2b-package.json", root),
      "utf8",
    ),
  ) as {
    status: string;
    target: {
      project: string;
      branch: string;
      database: string;
      operator: string;
    };
    files: { path: string; sha256: string }[];
  };
  if (
    manifest.status !== "PROPOSED_NOT_APPROVED" ||
    JSON.stringify(manifest.target) !==
      JSON.stringify({
        project: "damp-sun-42828904",
        branch: "br-solitary-dawn-b400xlnv",
        database: "neondb",
        operator: "neondb_owner",
      }) ||
    manifest.files.length !== allowed.length ||
    manifest.files.some(
      (f, i) =>
        f.path !== allowed[i] ||
        createHash("sha256")
          .update(readFileSync(new URL(f.path, root)))
          .digest("hex") !== f.sha256,
    )
  )
    throw new Error("Security package mismatch");
  for (const [name, hash] of [
    [
      "0000_p1_foundation_candidate.sql",
      "c0ad4a8291bc820cefd10a47302cb7852ee206ee07680e7bfd571fb78399533e",
    ],
    [
      "0001_p1_security_deny_candidate.sql",
      "3d38a1c22bc237986f6dc96055c64eba35de8635afe934f8165a5e6e5ad635eb",
    ],
  ])
    if (
      createHash("sha256")
        .update(readFileSync(new URL("db/migrations/" + name, root)))
        .digest("hex") !== hash
    )
      throw new Error("Applied baseline changed");
  return { ...manifest, executionSupported: false };
}
if (
  process.argv[1]
    ?.replaceAll("\\", "/")
    .endsWith("/check-security-activation.ts")
) {
  try {
    if (
      process.argv.length > 3 ||
      !["--plan", "--check"].includes(process.argv[2] ?? "--plan")
    )
      throw new Error("Execution is not supported");
    console.log(JSON.stringify(activationPlan(), null, 2));
  } catch {
    console.error(
      "STOP: offline security package validation failed. No connection or execution attempted.",
    );
    process.exitCode = 1;
  }
}
