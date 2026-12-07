import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
const root = new URL("../docs/02-management/security/", import.meta.url);
const manifest = z
  .object({
    status: z.literal("PROPOSED_NOT_APPROVED"),
    file: z.literal("milestone-c-staff-candidate.sql"),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    prerequisites: z
      .array(
        z.object({
          name: z.enum([
            "milestone2-security-candidate.sql",
            "milestone2b-invitation-candidate.sql",
            "milestone-a-onboarding-candidate.sql",
            "milestone-a-tracking-candidate.sql",
            "milestone-b-buildings-candidate.sql",
          ]),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .length(5),
  })
  .parse(
    JSON.parse(readFileSync(new URL("milestone-c-package.json", root), "utf8")),
  );
if (new Set(manifest.prerequisites.map((p) => p.name)).size !== 5)
  throw new Error("Incomplete prerequisite set");
for (const file of [
  { name: manifest.file, sha256: manifest.sha256 },
  ...manifest.prerequisites,
])
  if (
    createHash("sha256")
      .update(readFileSync(new URL(file.name, root)))
      .digest("hex") !== file.sha256
  )
    throw new Error(`Package hash mismatch: ${file.name}`);
console.log(
  "PASS: Milestone C and five prerequisite SQL hashes match. Offline verification only; no execution path.",
);
