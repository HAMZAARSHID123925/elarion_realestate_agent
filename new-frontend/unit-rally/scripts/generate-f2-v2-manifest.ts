/** Offline, deterministic candidate generation ONLY. Never touches original F2. */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { milestoneFFiles } from "./check-milestone-f";
const root = new URL("../", import.meta.url);
writeFileSync(
  new URL("docs/02-management/security/milestone-f2-v2-package.json", root),
  JSON.stringify(
    {
      status: "PROPOSED_NOT_APPROVED",
      revision: 2,
      tempPolicy: "F2_V2_RETAIN_PUBLIC_TEMP",
      parentPackageSha256:
        "22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8",
      target: {
        project: "damp-sun-42828904",
        branch: "br-solitary-dawn-b400xlnv",
        database: "neondb",
      },
      files: milestoneFFiles.map((path) => {
        const bytes = readFileSync(new URL(path, root));
        if (bytes.includes(Buffer.from("\r\n")))
          throw new Error(
            "Canonical LF required before freezing F2 v2 sources",
          );
        return {
          path,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        };
      }),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Generated proposed F2 v2 manifest offline; no approval or database operation.",
);
