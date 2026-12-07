import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { verifyFunctionSecurity } from "../../scripts/lib/function-security";

async function fixture() {
  const db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS;
    CREATE ROLE neondb_owner NOLOGIN NOSUPERUSER BYPASSRLS;
    GRANT CREATE ON DATABASE postgres TO neondb_owner;
    GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner;
    SET ROLE neondb_owner;
    ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
    BEGIN;`);
  for (const m of loadPackage().migrations) await db.exec(m.sql);
  await db.exec("COMMIT");
  const client = {
    query: async (sql: string, values?: unknown[]) => ({
      rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
    }),
  };
  return { db, client };
}
const denied = (p: Promise<unknown>) =>
  assert.rejects(
    p,
    (e: unknown) =>
      !!e && typeof e === "object" && "code" in e && e.code === "42501",
  );

test("PG18.6 non-superuser installs trusted extension without changing bootstrap function ACLs", async () => {
  const { db, client } = await fixture();
  try {
    const version = (
      await db.query<{ version: string; superuser: boolean }>(
        "SELECT current_setting('server_version') AS version,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser",
      )
    ).rows[0]!;
    assert.equal(version.version, "18.6");
    assert.equal(version.superuser, false);
    await verifyFunctionSecurity(client);
    const evidence = (
      await db.query<{
        count: number;
        bootstrap: boolean;
        execute: boolean;
        usage: boolean;
      }>(`SELECT count(*)::int AS count,bool_and(p.proowner=10) AS bootstrap,
      bool_and(has_function_privilege('unitrally_runtime',p.oid,'EXECUTE')) AS execute,
      has_schema_privilege('unitrally_runtime','unitrally_extensions','USAGE') AS usage
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='unitrally_extensions'`)
    ).rows[0]!;
    assert.deepEqual(evidence, {
      count: 212,
      bootstrap: true,
      execute: true,
      usage: false,
    });
    await db.exec("SET ROLE unitrally_runtime");
    await denied(db.exec("SELECT unitrally_extensions.gbtreekey4_in('x')"));
    await denied(db.exec("SELECT 'x'::unitrally_extensions.gbtreekey4"));
    await denied(
      db.exec(
        "CREATE FUNCTION unitrally_extensions.spoof() RETURNS int LANGUAGE sql AS 'SELECT 1'",
      ),
    );
    await denied(db.exec("SELECT public.reject_audit_mutation()"));
  } finally {
    await db.close();
  }
});

test("application functions stay default-denied; PUBLIC/runtime grants and definers fail review", async () => {
  const { db, client } = await fixture();
  try {
    await db.exec(
      "CREATE FUNCTION public.security_probe() RETURNS int LANGUAGE sql AS 'SELECT 1'",
    );
    await verifyFunctionSecurity(client);
    await db.exec("SET ROLE unitrally_runtime");
    await denied(db.exec("SELECT public.security_probe()"));
    await db.exec("RESET ROLE; SET ROLE neondb_owner");
    for (const grantee of ["PUBLIC", "unitrally_runtime"]) {
      await db.exec(
        "GRANT EXECUTE ON FUNCTION public.security_probe() TO " + grantee,
      );
      await assert.rejects(
        verifyFunctionSecurity(client),
        /function ownership/,
      );
      await db.exec(
        "REVOKE EXECUTE ON FUNCTION public.security_probe() FROM " + grantee,
      );
    }
    await db.exec("ALTER FUNCTION public.security_probe() SECURITY DEFINER");
    await assert.rejects(verifyFunctionSecurity(client), /function ownership/);
  } finally {
    await db.close();
  }
});

test("extension schema is not a blanket function exemption; foreign ownership/membership rejects", async () => {
  const { db, client } = await fixture();
  try {
    await db.exec(
      "CREATE FUNCTION unitrally_extensions.unreviewed() RETURNS int LANGUAGE sql AS 'SELECT 1'",
    );
    await assert.rejects(verifyFunctionSecurity(client), /function ownership/);
    await db.exec("DROP FUNCTION unitrally_extensions.unreviewed()");
    // A bootstrap-owned function without extension membership must also fail closed.
    await db.exec(
      "RESET ROLE; CREATE FUNCTION unitrally_extensions.spoof() RETURNS int LANGUAGE sql AS 'SELECT 1'; SET ROLE neondb_owner",
    );
    await assert.rejects(verifyFunctionSecurity(client), /function ownership/);
    await db.exec(
      "RESET ROLE; DROP FUNCTION unitrally_extensions.spoof(); ALTER FUNCTION unitrally_extensions.gbtreekey4_in(cstring) OWNER TO neondb_owner; SET ROLE neondb_owner",
    );
    await assert.rejects(verifyFunctionSecurity(client), /function ownership/);
  } finally {
    await db.close();
  }
});

test("extension schema PUBLIC access and runtime role-assumption paths reject", async () => {
  const { db, client } = await fixture();
  try {
    for (const grantee of ["PUBLIC", "unitrally_runtime"]) {
      await db.exec("GRANT USAGE ON SCHEMA unitrally_extensions TO " + grantee);
      await assert.rejects(
        verifyFunctionSecurity(client),
        /schema is not private/,
      );
      await db.exec(
        "REVOKE USAGE ON SCHEMA unitrally_extensions FROM " + grantee,
      );
    }
    await db.exec(
      "RESET ROLE; GRANT neondb_owner TO unitrally_runtime; SET ROLE neondb_owner",
    );
    await assert.rejects(verifyFunctionSecurity(client), /assume\/inherit/);
  } finally {
    await db.close();
  }
});

test("retained extension ACLs do not grant application data or RLS bypass", async () => {
  const { db, client } = await fixture();
  try {
    await db.exec(
      "INSERT INTO companies(name) VALUES ('Synthetic protected company'); GRANT SELECT,INSERT ON companies TO unitrally_runtime; SET ROLE unitrally_runtime",
    );
    assert.equal((await db.query("SELECT * FROM companies")).rows.length, 0);
    await denied(db.exec("INSERT INTO companies(name) VALUES ('forbidden')"));
    await denied(db.exec("SELECT * FROM unitrally_auth.session"));
    await denied(db.exec("ALTER TABLE companies DISABLE ROW LEVEL SECURITY"));
    await db.exec("RESET ROLE; SET ROLE neondb_owner");
    await verifyFunctionSecurity(client);
  } finally {
    await db.close();
  }
});
