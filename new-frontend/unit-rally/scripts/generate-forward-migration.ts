import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { reconcileSchema } from "./reconcile-activation-schema";
async function main() {
  if (process.argv.length !== 2) throw new Error();
  const head = JSON.parse(
    readFileSync(
      new URL("../db/activation-head/0002_snapshot.json", import.meta.url),
      "utf8",
    ),
  );
  const current = generateDrizzleJson(schema, head.id),
    sql = await generateMigration(head, current);
  if (!sql.length) {
    await reconcileSchema();
    console.log(
      "No forward application-model changes. Activation-owned intervals are not regenerated.",
    );
    return;
  }
  const folder = new URL("../db/forward-candidates/", import.meta.url);
  mkdirSync(folder, { recursive: true });
  const path = new URL("next_application_candidate.sql", folder);
  try {
    readFileSync(path);
    throw new Error("Existing candidate requires review");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  writeFileSync(
    path,
    "-- OFFLINE ONLY: requires approved activation head and independent review.\n" +
      sql.join("\n"),
  );
  console.log(
    "Forward candidate prepared locally; original migrations/journal unchanged. No database access.",
  );
}
main().catch(() => {
  console.error(
    "STOP: forward generation failed; no database operation attempted.",
  );
  process.exitCode = 1;
});
