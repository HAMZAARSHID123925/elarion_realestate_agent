import { format } from "prettier";
/** Forward, offline generation. Never loads environments, connects, applies or edits P1 history. */
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import * as base from "../src/lib/db/schema";
import * as phase2 from "../src/lib/db/phase2-schema";
import * as phase3 from "../src/lib/db/phase3-schema";
async function main() {
  if (process.argv.length !== 2) throw Error("No execution options supported");
  const root = new URL("../", import.meta.url),
    head = JSON.parse(
      readFileSync(
        new URL("db/phase2-candidates/0003_snapshot.json", root),
        "utf8",
      ),
    );
  const next = generateDrizzleJson({ ...base, ...phase2, ...phase3 }, head.id);
  const statements = await generateMigration(head, next);
  if (
    statements.some((s) =>
      /\bDROP\b|\bALTER TABLE "(?:unitrally_|properties|units|floors|blocks|companies)/i.test(
        s,
      ),
    )
  )
    throw Error("Unexpected alteration outside new Phase 3 objects");
  const folder = new URL("db/phase3-candidates/", root);
  mkdirSync(folder, { recursive: true });
  const constraints = readFileSync(
    new URL("docs/02-management/security/phase3-integrity.sql", root),
    "utf8",
  );
  const sql =
    "-- OFFLINE PHASE 3 CANDIDATE. Separate migration/security approval required.\nBEGIN;\nSET LOCAL search_path=pg_catalog,public,unitrally_extensions,pg_temp;\n" +
    statements
      .join("\n")
      .replace(/(CREATE TABLE|ALTER TABLE) "([a-z_]+)"/g, '$1 "public"."$2"') +
    "\n" +
    constraints +
    "\nCOMMIT;\n";
  writeFileSync(new URL("0004_billing_candidate.sql", folder), sql);
  writeFileSync(
    new URL("0004_snapshot.json", folder),
    await format(JSON.stringify(next), { parser: "json" }),
  );
  writeFileSync(
    new URL("manifest.json", folder),
    JSON.stringify(
      {
        status: "PROPOSED_NOT_APPROVED",
        parent: "db/phase2-candidates/0003_snapshot.json",
        migration: "0004_billing_candidate.sql",
        sha256: createHash("sha256").update(sql).digest("hex"),
        execution: "NONE; not in the applied journal",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Phase 3 forward candidate generated offline; no applied journal changed.",
  );
}
void main().catch(() => {
  console.error("Phase 3 generation stopped; no database operation.");
  process.exitCode = 1;
});
