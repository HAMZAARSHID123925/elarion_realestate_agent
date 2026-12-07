import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { installNativeFixture } from "../support/native-security-fixture";
import { localDisposableOptions } from "../support/multi-session";

test("native security rehearsal refuses remote or unconfirmed targets", () => {
  for (const url of [
    "postgres://u:p@ep-example.neon.tech/unitrally_native_test",
    "postgres://u:p@127.0.0.1/neondb",
    "postgres://u:p@127.0.0.1/unitrally_native_test?host=remote",
  ]) {
    assert.throws(() =>
      localDisposableOptions(url, "unitrally-native-disposable"),
    );
  }
  assert.throws(() =>
    localDisposableOptions(
      "postgres://u:p@127.0.0.1/unitrally_native_test",
      undefined,
    ),
  );
  const source = readFileSync(
    new URL("../../scripts/rehearse-security-concurrency.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    source.indexOf("await independentBackends") <
      source.indexOf("await installNativeFixture"),
  );
  assert.match(
    source,
    /state\.roles === 0 &&\s+state\.objects === 0 &&\s+state\.schemas === 0/,
  );
  assert.match(source, /pg_blocking_pids/);
  assert.doesNotMatch(
    source,
    /process\.env\.DATABASE_URL|dotenv|\.env\.local|DROP |TRUNCATE /,
  );
});

test("shared native rehearsal synthetic fixture installs actual SQL offline; this is NOT independent backend evidence", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await installNativeFixture({
      query: async (sql, values) => ({
        rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
      }),
      exec: (sql) =>
        db.exec(
          sql.replaceAll(
            "ON DATABASE unitrally_native_test TO",
            "ON DATABASE postgres TO",
          ),
        ),
    });
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM public.companies",
        )
      ).rows[0]?.n,
      2,
    );
    await db.exec("SET ROLE unitrally_runtime");
    assert.equal(
      (
        await db.query<{ allowed: boolean }>(
          "SELECT unitrally_security.authorize('60000000-0000-4000-8000-000000000001',NULL,'property.read') allowed",
        )
      ).rows[0]?.allowed,
      false,
    );
    await assert.rejects(
      db.query("SELECT unitrally_security.verified_context()"),
    );
    await assert.rejects(
      db.query("UPDATE public.properties SET name='forbidden'"),
    );
  } finally {
    await db.close();
  }
});
