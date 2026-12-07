import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import {
  executeApprovedPackage,
  loadPackage,
  requireApproval,
  postconditions,
  tableNames,
  target,
  type QueryClient,
} from "../../scripts/lib/phase1-migration-package";

test("postcondition catalog SQL verifies real deny-only objects and tracking in embedded PostgreSQL", async () => {
  const db = new PGlite({ extensions: { btree_gist } }),
    pkg = loadPackage();
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER BYPASSRLS NOLOGIN; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner; BEGIN; CREATE SCHEMA drizzle; REVOKE ALL ON SCHEMA drizzle FROM PUBLIC,unitrally_runtime; CREATE TABLE drizzle.__drizzle_migrations(id SERIAL PRIMARY KEY,hash text NOT NULL,created_at bigint); ALTER TABLE drizzle.__drizzle_migrations ENABLE ROW LEVEL SECURITY; ALTER TABLE drizzle.__drizzle_migrations FORCE ROW LEVEL SECURITY;",
    );
    for (const m of pkg.migrations) {
      await db.exec(m.sql);
      await db.query(
        "INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ($1,$2)",
        [m.sha256, m.when],
      );
    }
    await db.exec("COMMIT");
    await postconditions(
      {
        query: async (sql, values) => ({
          rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
        }),
      },
      pkg,
    );
    await db.exec("ALTER TABLE public.units NO FORCE ROW LEVEL SECURITY");
    await assert.rejects(
      postconditions(
        {
          query: async (sql, values) => ({
            rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
          }),
        },
        pkg,
      ),
      /RLS/,
    );
  } finally {
    await db.close();
  }
});

function harness(
  fail:
    | "target"
    | "role"
    | "missing-role"
    | "objects"
    | "lock"
    | "ddl"
    | "post"
    | "commit"
    | null = null,
) {
  const pkg = loadPackage(),
    queries: string[] = [];
  const client: QueryClient = {
    async query(sql) {
      queries.push(sql);
      if (sql === "COMMIT" && fail === "commit") throw Error("network lost");
      if (sql === pkg.migrations[0]!.sql && fail === "ddl")
        throw Error("SQL failed");
      let rows: Record<string, unknown>[] = [];
      if (sql.startsWith("SELECT current_database()"))
        rows = [
          {
            ...target,
            session_operator: target.operator,
            version: 180006,
            strings: "on",
            database: fail === "target" ? "other" : target.database,
          },
        ];
      else if (sql.startsWith("SELECT datcollate"))
        rows = [
          { datcollate: "C.UTF-8", datctype: "C.UTF-8", datlocprovider: "b" },
        ];
      else if (sql.startsWith("SELECT rolcanlogin"))
        rows =
          fail === "missing-role"
            ? [{}]
            : [
                {
                  rolcanlogin: false,
                  rolsuper: false,
                  rolinherit: false,
                  rolcreaterole: false,
                  rolcreatedb: false,
                  rolreplication: false,
                  rolbypassrls: fail === "role",
                },
              ];
      else if (sql.startsWith("SELECT r.rolname AS role,"))
        rows = [
          {
            role: "unitrally_runtime",
            member: "neondb_owner",
            grantor: "cloud_admin",
            admin_option: true,
            inherit_option: false,
            set_option: false,
          },
        ];
      else if (sql.startsWith("SELECT count(*)")) rows = [{ count: 0 }];
      else if (sql.startsWith("SELECT oid FROM pg_class") && fail === "objects")
        rows = [{ oid: 1 }];
      else if (sql.startsWith("SELECT name FROM pg_available_extensions"))
        rows = [{ name: "btree_gist" }];
      else if (sql.startsWith("SELECT has_database_privilege"))
        rows = [
          {
            db_create: false,
            schema_create: false,
            temp: true,
            connect: true,
            usage: true,
            owner: "pg_database_owner",
          },
        ];
      else if (sql.startsWith("SELECT r.rolname AS creator"))
        rows = [
          {
            creator: "cloud_admin",
            schema: "public",
            kind: "S",
            acl: "{neon_superuser=r*w*U*/cloud_admin}",
          },
          {
            creator: "cloud_admin",
            schema: "public",
            kind: "r",
            acl: "{neon_superuser=a*r*w*d*D*m*/cloud_admin}",
          },
          {
            creator: "neondb_owner",
            schema: "global",
            kind: "T",
            acl: "{neondb_owner=U/neondb_owner}",
          },
          {
            creator: "neondb_owner",
            schema: "global",
            kind: "f",
            acl: "{neondb_owner=X/neondb_owner}",
          },
        ];
      else if (sql.startsWith("SELECT nspacl::text AS acl"))
        rows = [
          {
            acl: "{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner,unitrally_runtime=U/pg_database_owner}",
          },
        ];
      else if (sql.startsWith("SELECT pg_get_userbyid(datdba) AS owner"))
        rows = [
          {
            owner: "neondb_owner",
            acl: "{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner}",
          },
        ];
      else if (sql.startsWith("SELECT pg_try_advisory"))
        rows = [{ locked: fail !== "lock" }];
      else if (sql.startsWith("SELECT n.nspname||'.'"))
        rows =
          fail === "post"
            ? []
            : tableNames.map((name) => ({
                name,
                enabled: true,
                forced: true,
                owner: target.operator,
              }));
      else if (sql.startsWith("SELECT conname"))
        rows = [
          "audit_provisioning_company_fk",
          "grant_company_no_overlap",
          "grant_property_no_overlap",
        ].map((conname) => ({ conname }));
      else if (sql.startsWith("SELECT tgname"))
        rows = ["audit_no_truncate", "audit_no_update_delete"].map(
          (tgname) => ({ tgname }),
        );
      else if (sql.startsWith("SELECT e.extname,e.extversion"))
        rows = [
          {
            extname: "btree_gist",
            extversion: "1.8",
            schema: "unitrally_extensions",
            owner: "neondb_owner",
            relocatable: true,
            functions: 212,
          },
        ];
      else if (
        sql.startsWith(
          "SELECT p.oid FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace",
        )
      )
        rows = [{ oid: 1 }];
      else if (sql.startsWith("SELECT relrowsecurity AS enabled"))
        rows = [{ enabled: true, forced: true }];
      else if (sql.startsWith("SELECT hash,created_at"))
        rows = pkg.migrations.map((m) => ({
          hash: m.sha256,
          created_at: String(m.when),
        }));
      return { rows };
    },
  };
  const approval = {
    confirmation: "EXECUTE DENY-ONLY P1 SCHEMA",
    batchHash: pkg.batchHash,
    target,
    approvedBy: "synthetic test operator; NOT a founder approval",
    approvedAt: "2026-01-01T00:00:00Z",
  };
  return { client, pkg, queries, approval };
}
test("migration manifest hashes/journal and approval bind the exact package offline", () => {
  const { pkg, approval } = harness();
  assert.equal(pkg.migrations.length, 2);
  requireApproval(approval, pkg);
  assert.throws(() =>
    requireApproval(approval, {
      ...pkg,
      migrations: pkg.migrations.map((m, index) =>
        index === 0 ? { ...m, sql: m.sql + "-- tampered" } : m,
      ),
    }),
  );
  for (const patch of [
    { batchHash: "wrong" },
    { confirmation: "yes" },
    { target: { ...target, database: "other" } },
    { approvedBy: "" },
    { approvedAt: "invalid" },
  ])
    assert.throws(() => requireApproval({ ...approval, ...patch }, pkg));
});
test("missing approval and failed catalog preflight cannot reach any schema write", async () => {
  const absent = harness();
  await assert.rejects(executeApprovedPackage(absent.client, absent.pkg, null));
  assert.deepEqual(absent.queries, []);
  for (const failure of [
    "target",
    "role",
    "missing-role",
    "objects",
    "lock",
  ] as const) {
    const h = harness(failure);
    await assert.rejects(executeApprovedPackage(h.client, h.pkg, h.approval));
    assert.equal(
      h.queries.some((q) => /^(CREATE|ALTER|REVOKE|INSERT)/.test(q)),
      false,
    );
    assert.equal(h.queries.at(-1), "ROLLBACK");
  }
  const drift = harness();
  await assert.rejects(
    executeApprovedPackage(drift.client, drift.pkg, drift.approval, {}),
  );
  assert.equal(
    drift.queries.some((q) => /^(CREATE|ALTER|REVOKE|INSERT)/.test(q)),
    false,
  );
});
test("tracking and both deny-only candidates commit together after postconditions", async () => {
  const h = harness();
  await executeApprovedPackage(h.client, h.pkg, h.approval);
  assert.equal(h.queries[0], "BEGIN READ WRITE");
  assert.equal(h.queries.at(-1), "COMMIT");
  const ddlIndex = h.queries.indexOf("CREATE SCHEMA drizzle");
  assert.ok(
    ddlIndex >
      h.queries.findIndex((q) => q.startsWith("SELECT r.rolname AS creator")),
  );
  assert.ok(h.queries.indexOf(h.pkg.migrations[0]!.sql) > ddlIndex);
  assert.ok(
    h.queries.indexOf(h.pkg.migrations[1]!.sql) >
      h.queries.indexOf(h.pkg.migrations[0]!.sql),
  );
  assert.equal(
    h.queries.filter((q) => q.startsWith("INSERT INTO drizzle")).length,
    2,
  );
});
test("DDL/postcondition failures roll back; uncertain COMMIT never retries or claims rollback", async () => {
  for (const failure of ["ddl", "post"] as const) {
    const h = harness(failure);
    await assert.rejects(
      executeApprovedPackage(h.client, h.pkg, h.approval),
      /rolled back/,
    );
    assert.equal(h.queries.at(-1), "ROLLBACK");
    assert.equal(h.queries.includes("COMMIT"), false);
  }
  const h = harness("commit");
  await assert.rejects(
    executeApprovedPackage(h.client, h.pkg, h.approval),
    /COMMIT OUTCOME UNCERTAIN/,
  );
  assert.equal(h.queries.at(-1), "COMMIT");
  assert.equal(
    h.queries.filter((q) => q === h.pkg.migrations[0]!.sql).length,
    1,
  );
});
