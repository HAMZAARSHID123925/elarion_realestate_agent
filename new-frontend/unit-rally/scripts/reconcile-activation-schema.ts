/** Forward Drizzle head for future DIFF generation only. Never executes SQL. */
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import * as schema from "../src/lib/db/schema";
import { format } from "prettier";
const root = new URL("../", import.meta.url);
export async function reconcileSchema() {
  const previous = JSON.parse(
    readFileSync(
      new URL("db/migrations/meta/0001_snapshot.json", root),
      "utf8",
    ),
  );
  const current = generateDrizzleJson(schema, previous.id);
  // Fixed identity: repeated offline checks cannot create a random migration head.
  const head = {
    ...current,
    id: "03f1a02e-0000-4000-8000-000000000002",
    prevId: previous.id,
  };
  const sql = await generateMigration(previous, head);
  if (
    sql.length !== 3 ||
    sql.some(
      (statement) =>
        !statement.startsWith('ALTER TABLE "invitation_grants" ADD ') ||
        !/grant_valid_from|grant_valid_to|invitation_grant_dates/.test(
          statement,
        ),
    )
  )
    throw new Error("Unexpected forward schema drift; stop generation");
  const snapshot = await format(JSON.stringify(head), { parser: "json" });
  return {
    snapshot,
    sha256: createHash("sha256").update(snapshot).digest("hex"),
    sql,
  };
}
if (
  process.argv[1]
    ?.replaceAll("\\", "/")
    .endsWith("/reconcile-activation-schema.ts")
) {
  void (async () => {
    try {
      const mode = process.argv[2] ?? "--check";
      if (
        process.argv.length > 3 ||
        !["--check", "--write-head"].includes(mode)
      )
        throw new Error();
      const result = await reconcileSchema(),
        path = new URL("db/activation-head/0002_snapshot.json", root);
      if (mode === "--write-head") {
        mkdirSync(new URL("db/activation-head/", root), { recursive: true });
        writeFileSync(path, result.snapshot);
      } else if (readFileSync(path, "utf8") !== result.snapshot)
        throw new Error();
      console.log(
        JSON.stringify({
          status: "FORWARD_HEAD_MATCH",
          snapshotSha256: result.sha256,
          changes: 3,
          executed: false,
          originalJournalUnchanged: true,
        }),
      );
    } catch {
      console.error(
        "STOP: forward Drizzle head mismatch. No database connection or migration attempted.",
      );
      process.exitCode = 1;
    }
  })();
}
