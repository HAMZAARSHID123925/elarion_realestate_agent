import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import {
  assertRestrictedRole,
  assertTransport,
  deniedCapabilities,
  runtimeRoleCheck,
  verifyRuntimeConnection,
  type VerificationClient,
  assertRuntimeDataBoundary,
} from "../../src/lib/db/security";

const restricted = {
  ...Object.fromEntries(deniedCapabilities.map((key) => [key, false])),
  current_role: "unitrally_runtime",
  session_role: "unitrally_runtime",
};

test("runtime data boundary rejects missing, extra and elevated table privilege evidence", () => {
  assert.doesNotThrow(() => assertRuntimeDataBoundary([{ exposed: 0 }]));
  for (const evidence of [
    [],
    [{}],
    [{ exposed: 1 }],
    [{ exposed: "0" }],
    [{ exposed: 0, extra: false }],
    [{ exposed: 0 }, { exposed: 0 }],
    null,
  ])
    assert.throws(() => assertRuntimeDataBoundary(evidence));
});

test("transport requires verified TLS and actual selected PLUS mechanism", () => {
  assert.doesNotThrow(() => assertTransport(true, true, "SCRAM-SHA-256-PLUS"));
  assert.doesNotThrow(() => assertTransport(true, false, undefined));
  for (const mechanism of [undefined, "SCRAM-SHA-256", "offered-PLUS"])
    assert.throws(() => assertTransport(true, true, mechanism));
  assert.throws(() => assertTransport(false, false, "SCRAM-SHA-256-PLUS"));
});

test("role evidence requires exactly one complete safe row and exact login identity", () => {
  assert.doesNotThrow(() => assertRestrictedRole([restricted]));
  for (const rows of [
    undefined,
    null,
    {},
    restricted,
    [],
    [{}],
    [null],
    [restricted, restricted],
    [{ ...restricted, unexpected: false }],
    [{ ...restricted, current_role: "neondb_owner" }],
    [{ ...restricted, session_role: "other_admin" }],
  ])
    assert.throws(() => assertRestrictedRole(rows));
  for (const key of deniedCapabilities) {
    for (const value of [true, undefined, null, 0, "false"])
      assert.throws(() =>
        assertRestrictedRole([{ ...restricted, [key]: value }]),
      );
    const partial: Record<string, unknown> = { ...restricted };
    delete partial[key];
    assert.throws(() => assertRestrictedRole([partial]));
  }
});

function fixture() {
  const commands: string[] = [];
  const releases: boolean[] = [];
  let rows: unknown[] = [restricted];
  let failAt = "";
  const client: VerificationClient = {
    async query(sql) {
      commands.push(sql);
      if (sql === failAt) throw new Error("private-driver-details");
      return {
        rows:
          sql === runtimeRoleCheck
            ? rows
            : sql === "SELECT 1 AS connected"
              ? [{ connected: 1 }]
              : [],
      };
    },
    release(destroy) {
      releases.push(destroy === true);
    },
  };
  return {
    client,
    commands,
    releases,
    setRows: (value: unknown[]) => {
      rows = value;
    },
    failAt: (value: string) => {
      failAt = value;
    },
  };
}

test("each reused checkout rechecks role drift before connectivity query", async () => {
  const f = fixture();
  assert.deepEqual(
    await verifyRuntimeConnection(
      async () => f.client,
      () => {},
    ),
    { connected: true },
  );
  assert.deepEqual(f.releases, [false]);
  f.setRows([{ ...restricted, bypass_rls: true }]);
  const before = f.commands.length;
  await assert.rejects(
    verifyRuntimeConnection(
      async () => f.client,
      () => {},
    ),
    /access denied/,
  );
  assert.ok(f.commands.slice(before).includes(runtimeRoleCheck));
  assert.ok(!f.commands.slice(before).includes("SELECT 1 AS connected"));
  assert.deepEqual(f.releases, [false, true]);
  assert.equal(f.commands.at(-1), "ROLLBACK");
});

test("database and transport errors are redacted and destroy connections", async () => {
  for (const stage of [
    "BEGIN READ ONLY",
    "SET LOCAL search_path = pg_catalog, pg_temp",
    runtimeRoleCheck,
    "SELECT 1 AS connected",
    "COMMIT",
  ]) {
    const f = fixture();
    f.failAt(stage);
    await assert.rejects(
      verifyRuntimeConnection(
        async () => f.client,
        () => {},
      ),
      (error: unknown) =>
        error instanceof Error &&
        !error.message.includes("private-driver-details"),
    );
    assert.deepEqual(f.releases, [true]);
  }
  const f = fixture();
  f.failAt("ROLLBACK");
  await assert.rejects(
    verifyRuntimeConnection(
      async () => f.client,
      () => {
        throw new Error("TLS");
      },
    ),
  );
  assert.deepEqual(f.releases, [true]);
  assert.ok(!f.commands.includes("BEGIN READ ONLY"));
  await assert.rejects(
    verifyRuntimeConnection(
      async () => {
        throw new Error("private-acquire");
      },
      () => {},
    ),
    /Details suppressed/,
  );
});

test("pinned pg hook records selected mechanism on actual client authentication path offline", () => {
  const require = createRequire(import.meta.url);
  assert.equal(require("pg/package.json").version, "8.23.1");
  const { Client } = require("pg");
  const client = new Client({
    password: "synthetic-only",
    enableChannelBinding: true,
  });
  client.connection.stream = { getPeerCertificate: () => ({}) };
  let selected: string | undefined;
  client.connection.sendSASLInitialResponseMessage = (mechanism: string) => {
    selected = mechanism;
  };
  client._handleAuthSASL({
    mechanisms: ["SCRAM-SHA-256", "SCRAM-SHA-256-PLUS"],
  });
  assert.equal(selected, "SCRAM-SHA-256-PLUS");
  assert.doesNotThrow(() => assertTransport(true, true, selected));
  client._handleAuthSASL({ mechanisms: ["SCRAM-SHA-256"] });
  assert.throws(() => assertTransport(true, true, selected));
});

test("SQL artifacts separate NOLOGIN creation, ACL hardening and read-only verification", () => {
  const read = (name: string) =>
    readFileSync(
      new URL("../../docs/02-management/security/" + name, import.meta.url),
      "utf8",
    );
  const first = read("restricted-runtime-role.sql");
  assert.match(first, /CREATE ROLE unitrally_runtime NOLOGIN/);
  assert.doesNotMatch(first, /^\s*(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES)/m);
  assert.match(first, /pg_shdepend/);
  assert.match(first, /SESSION_USER <> 'neondb_owner'/);
  assert.match(first, /SET LOCAL search_path = pg_catalog, pg_temp/);
  const hardening = read("runtime-role-hardening.sql");
  assert.match(hardening, /FROM PUBLIC, unitrally_runtime/);
  assert.match(hardening, /IN SCHEMA public/);
  assert.match(hardening, /aclexplode/);
  assert.match(
    hardening,
    /Residual PUBLIC\/runtime default grant for application creator/,
  );
  assert.doesNotMatch(
    hardening.replace(/--[^\r\n]*/g, ""),
    /CREATE ROLE|ALTER ROLE/,
  );
  const defaultCreators = [
    ...hardening.matchAll(/ALTER DEFAULT PRIVILEGES FOR ROLE (\w+)/g),
  ].map((match) => match[1]);
  assert.ok(defaultCreators.length > 0);
  assert.ok(defaultCreators.every((creator) => creator === "neondb_owner"));
  assert.match(hardening, /Provider defaults differ from reviewed baseline/);
  assert.match(hardening, /Provider default ACL changed; rollback/);
  assert.match(
    hardening,
    /Provider\/operator effective privileges changed; rollback/,
  );
  assert.match(
    hardening,
    /WHERE d\.defaclrole=\(SELECT oid FROM pg_catalog\.pg_roles WHERE rolname='neondb_owner'\)/,
  );
  const grants = hardening.match(/^\s*GRANT .+;/gm)?.map((line) => line.trim());
  assert.deepEqual(grants, [
    "GRANT CONNECT ON DATABASE neondb TO unitrally_runtime;",
    "GRANT USAGE ON SCHEMA public TO unitrally_runtime;",
  ]);
  assert.doesNotMatch(
    hardening,
    /REVOKE .*FROM (cloud_admin|neon_superuser|neon_service)/,
  );
  assert.doesNotMatch(
    hardening,
    /^\s*REVOKE .*ON DATABASE neondb FROM PUBLIC;/m,
  );
  assert.match(hardening, /Package A must preserve database PUBLIC ACL/);
  assert.match(hardening, /IS DISTINCT FROM runtime_temp_before/);
  const tempPackage = read("database-public-temp-hardening.sql");
  assert.deepEqual(
    tempPackage.match(/^\s*(?:GRANT|REVOKE) .+;/gm)?.map((line) => line.trim()),
    ["REVOKE TEMPORARY ON DATABASE neondb FROM PUBLIC;"],
  );
  assert.doesNotMatch(
    tempPackage.replace(/--[^\r\n]*/g, ""),
    /ALTER DEFAULT PRIVILEGES|CREATE ROLE|ALTER ROLE/,
  );
  assert.match(
    tempPackage,
    /Package A explicit runtime grant evidence missing/,
  );
  const verification = read("runtime-role-verification.sql");
  assert.match(verification, /BEGIN READ ONLY/);
  assert.match(verification, /acldefault\(k.kind,c.oid\)/);
  const negatives = read("runtime-role-negative-tests.sql");
  assert.match(negatives, /has_any_column_privilege/);
  assert.match(negatives, /temp_denied/);
  assert.match(negatives, /application_table_fixture_count/);
  assert.doesNotMatch(
    negatives,
    /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|SET ROLE)\b/m,
  );
  assert.doesNotMatch(
    verification,
    /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE)\b/m,
  );
  const adapter = readFileSync(
    new URL("../../src/lib/db/client.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    adapter,
    /DATABASE_URL_DIRECT|drizzle\(|database:\s|pool:\s/,
  );
});
