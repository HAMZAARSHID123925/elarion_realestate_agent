import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { installNativeSecurity } from "../support/native-security-fixture";
import { readDevelopmentConfiguration } from "../../src/server/development/configuration";
import { assertDevelopmentDatabaseTarget } from "../../src/server/development/database-target";
import { createDevelopmentRouteAdapters } from "../../src/server/development/route-adapters";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { prepareDevelopmentBootstrap } from "../../src/server/development/bootstrap-plan";
import { developmentInbox } from "../../src/server/development/inbox-http";
import { checkMilestoneF } from "../../scripts/check-milestone-f";

const syntheticEnv = () => ({
  DATABASE_URL:
    "postgres://unitrally_runtime:synthetic-runtime-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
  DATABASE_URL_AUTH:
    "postgres://unitrally_auth_runtime:synthetic-auth-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
  DATABASE_URL_MAIL:
    "postgres://unitrally_mail_runtime:synthetic-mail-only@ep-example-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require",
  BETTER_AUTH_URL: "https://127.0.0.1:3000",
  BETTER_AUTH_SECRET: "synthetic-auth-only-".repeat(4),
  UNITRALLY_CONTEXT_KEY_ID: "development-f-v1",
  UNITRALLY_CONTEXT_KEY: "19".repeat(32),
  SECURITY_RATE_LIMIT_KEY: "21".repeat(32),
  UNITRALLY_DEVELOPMENT_UNTIL: new Date(Date.now() + 3600000).toISOString(),
  UNITRALLY_DELIVERY_KEYRING: JSON.stringify({
    active: "dev-outbox",
    keys: [
      {
        id: "dev-outbox",
        hex: "31".repeat(32),
        notBefore: new Date(Date.now() - 60000).toISOString(),
        notAfter: new Date(Date.now() + 3600000).toISOString(),
      },
    ],
  }),
});
test("development config requires distinct restricted service URLs, private valid keys and loopback HTTPS; no provider fallback", () => {
  assert.equal(checkMilestoneF().executionSupported, true);
  assert.equal(
    readDevelopmentConfiguration(syntheticEnv()).origin,
    "https://127.0.0.1:3000",
  );
  for (const patch of [
    { NODE_ENV: "production" },
    { BETTER_AUTH_URL: "http://127.0.0.1:3000" },
    { BETTER_AUTH_URL: "https://public.example.com" },
    { DATABASE_URL_MAIL: undefined },
    { DATABASE_URL_AUTH: undefined },
    {
      DATABASE_URL_AUTH: syntheticEnv().DATABASE_URL_AUTH.replace(
        "synthetic-auth-only",
        "synthetic-runtime-only",
      ),
    },
    { SECURITY_EMAIL_TRANSPORT: "resend" },
    { UNITRALLY_CONTEXT_KEY: "00".repeat(32) },
    { DATABASE_URL_MAIL: syntheticEnv().DATABASE_URL },
    { SECURITY_RATE_LIMIT_KEY: syntheticEnv().UNITRALLY_CONTEXT_KEY },
  ])
    assert.throws(() =>
      readDevelopmentConfiguration({ ...syntheticEnv(), ...patch }),
    );
});
test("development target evidence rejects absent, ambiguous and wrong-branch responses", async () => {
  for (const rows of [
    [],
    [{}],
    [{ database: "neondb", project: "damp-sun-42828904", branch: "other" }],
    [{}, {}],
  ])
    await assert.rejects(
      assertDevelopmentDatabaseTarget({ query: async () => ({ rows }) }),
    );
  await assertDevelopmentDatabaseTarget({
    query: async () => ({
      rows: [
        {
          database: "neondb",
          project: "damp-sun-42828904",
          branch: "br-solitary-dawn-b400xlnv",
        },
      ],
    }),
  });
});
test("secure-route adapters reject forged principals and validate commands before outbox selection", async () => {
  let outboxes = 0,
    connections = 0;
  const routes = createDevelopmentRouteAdapters({
    connection: {
      context: {
        keyId: "test",
        key: Buffer.alloc(32, 18),
        database: "postgres",
        lifetimeSeconds: 30,
      },
      acquire: async () => {
        connections++;
        throw Error("synthetic unavailable");
      },
      verify: async () => {},
    },
    outboxForCompany: () => {
      outboxes++;
      return null;
    },
  });
  assert.throws(() => routes.building({} as never));
  assert.throws(() => routes.staff({} as never));
  const principal = await resolvePrincipal(
    async () => ({
      user: {
        id: "synthetic",
        email: "synthetic@example.invalid",
        emailVerified: true,
      },
      session: {
        id: "synthetic-session",
        userId: "synthetic",
        expiresAt: new Date(Date.now() + 60000),
      },
    }),
    new Headers(),
  );
  const staff = routes.staff(principal);
  assert.throws(() => staff.mutate({ companyId: "forged" } as never));
  assert.equal(outboxes, 0);
  assert.equal(connections, 0);
  const gate = readFileSync(
    new URL(
      "../../src/server/development/approved-binding.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(gate, /return null/);
  assert.match(gate, /readDevelopmentAuthorization\(\)/);
  const authorization = readFileSync(
    new URL(
      "../../src/server/development/temp-authorization.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(authorization, /f-application-authorization\.json/);
  assert.match(gate, /packageSha256/);
  assert.match(authorization, /production/);
});
const verifier = (byte: number) =>
  `SCRAM-SHA-256$4096:${Buffer.alloc(16, byte).toString("base64")}$${Buffer.alloc(32, byte).toString("base64")}:${Buffer.alloc(32, byte + 1).toString("base64")}`;
const privateFixture = () => ({
  contextKey: Buffer.alloc(32, 37),
  expiresAt: new Date(Date.now() + 3600000),
  operatorPasswordHash: "a".repeat(32) + ":" + "b".repeat(128),
  verifiers: { runtime: verifier(1), auth: verifier(3), mail: verifier(5) },
});
test("private bootstrap planning rejects invalid/reused material and has no SQL interpolation of keys or verifiers", () => {
  for (const value of [
    { ...privateFixture(), contextKey: Buffer.alloc(32) },
    { ...privateFixture(), expiresAt: new Date(0) },
    { ...privateFixture(), operatorPasswordHash: "plaintext" },
    {
      ...privateFixture(),
      verifiers: { runtime: verifier(1), auth: verifier(1), mail: verifier(5) },
    },
  ])
    assert.throws(() => prepareDevelopmentBootstrap(value));
  const plan = prepareDevelopmentBootstrap(privateFixture());
  assert.ok(
    plan.some((s) => s.sql.includes("CREATE POLICY milestone_f_key_insert")),
  );
  assert.ok(
    plan.some((s) => s.sql.includes("DROP POLICY milestone_f_key_insert")),
  );
  assert.doesNotMatch(
    plan.map((s) => s.sql).join("\n"),
    /DISABLE ROW LEVEL|NO FORCE|LOGIN|SCRAM-SHA-256\$4096/,
  );
});
test("private bootstrap works under non-superuser operator, preserves FORCE RLS and removes temporary key insertion policy offline", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await installNativeSecurity({
      query: async (s, v) => ({
        rows: (await db.query<Record<string, unknown>>(s, v)).rows,
      }),
      exec: (s) =>
        db.exec(
          s.replaceAll(
            "ON DATABASE unitrally_native_test TO",
            "ON DATABASE postgres TO",
          ),
        ),
    });
    await db.exec("SET ROLE neondb_owner");
    await db.exec(
      readFileSync(
        new URL(
          "../../docs/02-management/security/phase1-worker-candidate.sql",
          import.meta.url,
        ),
        "utf8",
      )
        .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
        .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
    );
    await db.exec("RESET ROLE");
    // Model the observed Neon operator ADMIN-only incoming role membership.
    await db.exec(
      "GRANT unitrally_runtime, unitrally_policy_owner, unitrally_onboarding_owner TO neondb_owner WITH ADMIN TRUE, INHERIT FALSE, SET FALSE; SET ROLE neondb_owner; BEGIN",
    );
    const membershipSql =
      "SELECT roleid,member,grantor,admin_option,inherit_option,set_option FROM pg_auth_members ORDER BY roleid,member,grantor";
    const beforeMemberships = (await db.query(membershipSql)).rows;
    for (const s of prepareDevelopmentBootstrap(privateFixture()))
      if (s.values) await db.query(s.sql, s.values);
      else await db.exec(s.sql);
    await db.exec("COMMIT");
    assert.deepEqual((await db.query(membershipSql)).rows, beforeMemberships);
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM pg_policy WHERE polname='milestone_f_key_insert'",
        )
      ).rows[0]?.n,
      0,
    );
    assert.equal(
      (
        await db.query<{ rls: boolean; force: boolean }>(
          "SELECT c.relrowsecurity rls,c.relforcerowsecurity force FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='unitrally_security' AND c.relname='context_keys'",
        )
      ).rows[0]?.force,
      true,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime') AND rolcanlogin",
        )
      ).rows[0]?.n,
      0,
    );
    await db.exec("RESET ROLE");
    assert.equal(
      (
        await db.query<{ n: number }>(
          'SELECT count(*)::int n FROM unitrally_auth."user"',
        )
      ).rows[0]?.n,
      1,
    );
    await db.exec("SET ROLE unitrally_runtime");
    await assert.rejects(
      db.query("SELECT secret FROM unitrally_security.context_keys"),
    );
    await db.exec("RESET ROLE; SET ROLE neondb_owner");
    await assert.rejects(
      db.exec(
        readFileSync(
          new URL(
            "../../docs/02-management/security/milestone-f-development-access-candidate.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
      (error: unknown) =>
        !!error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P0001",
    );
    await db.exec("ROLLBACK");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM pg_roles WHERE rolname LIKE 'unitrally_%' AND rolcanlogin",
        )
      ).rows[0]?.n,
      0,
    );
  } finally {
    await db.close();
  }
});

test("development inbox is synthetic operator-only, CSRF/lease protected and denies revoked sessions", async () => {
  let active = true,
    takes = 0;
  const origin = "https://127.0.0.1:3000";
  const runtime = {
    origin,
    expiresAt: Date.now() + 60000,
    readSession: async () =>
      active
        ? {
            user: {
              id: "70000000-0000-4000-8000-000000000001",
              email: "development.operator@example.invalid",
              emailVerified: true,
            },
            session: {
              id: "synthetic",
              userId: "70000000-0000-4000-8000-000000000001",
              expiresAt: new Date(Date.now() + 60000),
            },
          }
        : null,
    take: () => {
      takes++;
      return {
        kind: "verification" as const,
        recipient: "synthetic@example.invalid",
        url: origin + "/activate#synthetic",
      };
    },
  };
  const request = (override = {}) =>
    new Request(origin + "/api/development/inbox", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        recipient: "synthetic@example.invalid",
        kind: "verification",
        ...override,
      }),
    });
  assert.equal((await developmentInbox(request(), null)).status, 404);
  assert.equal((await developmentInbox(request(), runtime)).status, 200);
  assert.equal(takes, 1);
  assert.equal(
    (
      await developmentInbox(
        request({ recipient: "employee@example.com" }),
        runtime,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await developmentInbox(
        new Request(origin + "/api/development/inbox", {
          method: "POST",
          headers: { origin: "https://untrusted.invalid" },
          body: "{}",
        }),
        runtime,
      )
    ).status,
    403,
  );
  active = false;
  assert.equal((await developmentInbox(request(), runtime)).status, 403);
  assert.equal(takes, 1);
  assert.equal(
    (await developmentInbox(request(), { ...runtime, expiresAt: 0 })).status,
    404,
  );
});
