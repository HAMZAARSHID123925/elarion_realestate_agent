/** LOCAL disposable probe only. Never reads DATABASE_URL/DIRECT or touches Neon. */
import { Client } from "pg";
import {
  independentBackends,
  localDisposableOptions,
} from "../tests/support/multi-session";
async function main() {
  if (process.argv.length !== 2 || !process.env.UNITRALLY_NATIVE_TEST_URL)
    throw new Error();
  const options = localDisposableOptions(
    process.env.UNITRALLY_NATIVE_TEST_URL,
    process.env.UNITRALLY_NATIVE_TEST_CONFIRMATION,
  );
  const a = new Client(options),
    b = new Client(options);
  try {
    await Promise.all([a.connect(), b.connect()]);
    await independentBackends(a, b);
    const identity = (
      await a.query(
        "SELECT current_database() AS database,current_setting('server_version_num')::int AS version",
      )
    ).rows;
    if (
      identity.length !== 1 ||
      identity[0].database !== "unitrally_native_test" ||
      identity[0].version < 180000 ||
      identity[0].version >= 190000
    )
      throw new Error();
    // Fresh isolated table; no reset/drop/truncate of existing work.
    const name = "race_" + crypto.randomUUID().replaceAll("-", "");
    await a.query("CREATE SCHEMA IF NOT EXISTS unitrally_native_probe");
    await a.query(
      `CREATE TABLE unitrally_native_probe.${name}(building uuid NOT NULL,identifier text NOT NULL,UNIQUE(building,identifier))`,
    );
    const sql = `INSERT INTO unitrally_native_probe.${name} VALUES('60000000-0000-4000-8000-000000000001','A1')`;
    const outcomes = await Promise.allSettled([a.query(sql), b.query(sql)]);
    if (
      outcomes.filter((r) => r.status === "fulfilled").length !== 1 ||
      outcomes.filter(
        (r) =>
          r.status === "rejected" &&
          (r.reason as { code: string }).code === "23505",
      ).length !== 1
    )
      throw new Error();
    console.log(
      "PASS: independent local backends admit exactly one duplicate key. Probe retained; full UnitRally authorization races remain separate acceptance.",
    );
  } finally {
    await Promise.allSettled([a.end(), b.end()]);
  }
}
main().catch(() => {
  console.error(
    "NOT RUN/PASS: native disposable concurrency probe unavailable or failed. No Neon operation attempted; details suppressed.",
  );
  process.exitCode = 1;
});
