import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
const root = new URL("../docs/02-management/security/", import.meta.url);
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const manifest = z
  .object({
    status: z.literal("PROPOSED_NOT_APPROVED"),
    file: z.literal("milestone-b-buildings-candidate.sql"),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    prerequisites: z
      .array(
        z.object({
          name: z.enum([
            "milestone2-security-candidate.sql",
            "milestone2b-invitation-candidate.sql",
            "milestone-a-onboarding-candidate.sql",
            "milestone-a-tracking-candidate.sql",
          ]),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .length(4),
  })
  .parse(
    JSON.parse(readFileSync(new URL("milestone-b-package.json", root), "utf8")),
  );
for (const file of [
  { name: manifest.file, sha256: manifest.sha256 },
  ...manifest.prerequisites,
]) {
  if (digest(readFileSync(new URL(file.name, root))) !== file.sha256)
    throw new Error(`Package hash mismatch: ${file.name}`);
}
console.log(
  "PASS: Milestone B SQL and four Milestone A prerequisite hashes match. Offline check only; no execution path.",
);
