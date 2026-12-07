import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  installNativeFixture,
  fixtureId,
} from "../support/native-security-fixture";
import {
  deniedCapabilities,
  assertRestrictedRole,
  runtimeRoleCheck,
} from "../../src/lib/db/security";
import {
  assertRetainedTempRole,
  verifyDevelopmentServiceRole,
  type ServiceRole,
} from "../../src/server/development/temp-authorization";
import { signContext } from "../../src/server/auth/identity-context";
import { resolvePrincipal } from "../../src/server/auth/session-contract";

test("retained TEMP changes one explicit capability, never owner/scope/role evidence", () => {
  for (const role of [
    "unitrally_runtime",
    "unitrally_auth_runtime",
    "unitrally_mail_runtime",
  ] as ServiceRole[]) {
    const row = {
      ...Object.fromEntries(deniedCapabilities.map((key) => [key, false])),
      current_role: role,
      session_role: role,
      database_temp: true,
    };
    assert.doesNotThrow(() => assertRetainedTempRole([row], role));
    for (const key of deniedCapabilities.filter((k) => k !== "database_temp"))
      assert.throws(() =>
        assertRetainedTempRole([{ ...row, [key]: true }], role),
      );
    for (const rows of [
      [],
      [row, row],
      [{ ...row, session_role: "neondb_owner" }],
      [{ ...row, database_temp: false }],
      [{ ...row, extra: false }],
      [{}],
    ])
      assert.throws(() => assertRetainedTempRole(rows, role));
    assert.throws(
      () => verifyDevelopmentServiceRole([row], role, assertRestrictedRole),
      "No private v2 receipt exists in this workspace",
    );
  }
});

test("original frozen F2 SQL/manifest remain exact and v2 never writes database ACLs", () => {
  const base = new URL("../../docs/02-management/security/", import.meta.url);
  for (const [file, hash] of [
    [
      "milestone-f-package.json",
      "22398ad1e8ebd56925779f5cc136c542f11f4e69c3ff8a343d41a02c6e070da8",
    ],
    [
      "milestone-f-development-access-candidate.sql",
      "efb826780d896347ba4941867a061f4d851646161aa7a4e9de142b7bb14e4cf5",
    ],
  ])
    assert.equal(
      createHash("sha256")
        .update(readFileSync(new URL(file!, base)))
        .digest("hex"),
      hash,
    );
  const sql = readFileSync(
    new URL("milestone-f2-v2-development-access-candidate.sql", base),
    "utf8",
  ).replace(/--[^\n]*/g, "");
  assert.doesNotMatch(
    sql,
    /\b(?:GRANT|REVOKE)\b|ALTER\s+DATABASE|CREATE\s+(?:ROLE|TABLE|SCHEMA)|ALTER\s+ROLE\s+(?:token_roles|cloud_admin|neon_)/i,
  );
  assert.match(sql, /PHASE1_MILESTONE_F2_V2_DEVELOPMENT/);
});

test("v2 access SQL runs under a non-superuser role with unchanged TEMP/ACLs and rejects repeat execution offline", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE ROLE neondb_owner CREATEROLE NOSUPERUSER; CREATE ROLE neon_superuser NOLOGIN; CREATE ROLE cloud_admin NOLOGIN; CREATE ROLE neon_service NOLOGIN; ALTER DATABASE postgres OWNER TO neondb_owner; SET SESSION AUTHORIZATION neondb_owner",
    );
    const roles = [
      "unitrally_runtime",
      "unitrally_auth_runtime",
      "unitrally_mail_runtime",
      "unitrally_policy_owner",
      "unitrally_access_owner",
      "unitrally_building_owner",
      "unitrally_onboarding_owner",
      "unitrally_staff_owner",
    ];
    for (const role of roles)
      await db.exec(`CREATE ROLE ${role} NOLOGIN NOINHERIT NOBYPASSRLS`);
    await db.exec(
      "GRANT CONNECT ON DATABASE postgres TO unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime; CREATE SCHEMA drizzle; CREATE TABLE drizzle.security_activation_batches(package_id text PRIMARY KEY,content_sha256 text,target jsonb,foundation_hashes jsonb); INSERT INTO drizzle.security_activation_batches SELECT x,'synthetic','{}','[]' FROM unnest(ARRAY['A','B','C','D','PHASE1_FINAL_ACTIVATION']) x; UPDATE drizzle.security_activation_batches SET content_sha256='da96c9452993afe616b0e30d3edceb41684d1744d417b27cd702b355d27c24ae' WHERE package_id='PHASE1_FINAL_ACTIVATION'; SET neon.project_id='damp-sun-42828904'; SET neon.branch_id='br-solitary-dawn-b400xlnv'; SET unitrally.milestone_f_approval='F2_V2_RETAIN_TEMP_EXACT_APPROVAL'",
    );
    const acl = (
      await db.query<{ acl: string }>(
        "SELECT datacl::text acl FROM pg_database WHERE datname=current_database()",
      )
    ).rows[0]!.acl;
    // Only environment fixtures differ: embedded database name, bootstrap LOGIN,
    // and observed ACL literal. The role/lease/postcondition operations are exact.
    const sql = readFileSync(
      new URL(
        "../../docs/02-management/security/milestone-f2-v2-development-access-candidate.sql",
        import.meta.url,
      ),
      "utf8",
    )
      .replace("current_database()<>'neondb'", "current_database()<>'postgres'")
      .replace(
        "('cloud_admin','neon_service','neondb_owner')",
        "('cloud_admin','neon_service','neondb_owner','postgres')",
      )
      .replaceAll(
        "{=Tc/neondb_owner,neondb_owner=CTc/neondb_owner,neon_superuser=CTc/neondb_owner,unitrally_runtime=c/neondb_owner,unitrally_auth_runtime=c/neondb_owner,unitrally_mail_runtime=c/neondb_owner}",
        acl,
      );
    await db.query(
      "SELECT set_config('unitrally.development_until',$1,false),set_config('unitrally.milestone_f_package_sha256',$2,false)",
      [new Date(Date.now() + 3500000).toISOString(), "a".repeat(64)],
    );
    await db.exec(sql);
    const state = (
      await db.query<{
        rolname: string;
        rolconnlimit: number;
        rolsuper: boolean;
        rolbypassrls: boolean;
        temp: boolean;
      }>(
        "SELECT rolname,rolconnlimit,rolsuper,rolbypassrls,has_database_privilege(oid,current_database(),'TEMP') temp FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_mail_runtime') ORDER BY rolname",
      )
    ).rows;
    assert.deepEqual(
      state.map((r) => r.rolconnlimit),
      [6, 2, 6],
    );
    assert.ok(state.every((r) => !r.rolsuper && !r.rolbypassrls && r.temp));
    assert.equal(
      (
        await db.query<{ acl: string }>(
          "SELECT datacl::text acl FROM pg_database WHERE datname=current_database()",
        )
      ).rows[0]?.acl,
      acl,
    );
    await assert.rejects(
      db.exec(sql),
      /Installed security package required|Restricted role baseline changed/,
    );
    await db.exec("ROLLBACK");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM drizzle.security_activation_batches WHERE package_id='PHASE1_MILESTONE_F2_V2_DEVELOPMENT'",
        )
      ).rows[0]?.n,
      1,
    );
  } finally {
    await db.close();
  }
});

test("offline PostgreSQL retained TEMP cannot shadow signed identity, hierarchy, grants or audit", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.waitReady;
    const key = await installNativeFixture({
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
    await db.exec(
      "CREATE FUNCTION public.temp_test_reject_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN RAISE EXCEPTION 'synthetic audit guard'; END $$; CREATE TRIGGER temp_test_audit BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.temp_test_reject_audit()",
    );
    const principal = await resolvePrincipal(
      async () => ({
        user: {
          id: "admin",
          email: "admin@example.invalid",
          emailVerified: true,
        },
        session: {
          id: "admin-session",
          userId: "admin",
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
      new Headers(),
    );
    const acl = await db.query<Record<string, unknown>>(
      "SELECT datacl::text FROM pg_database WHERE datname=current_database()",
    );
    await db.exec(
      "SET SESSION AUTHORIZATION unitrally_runtime; BEGIN; SET LOCAL search_path=pg_catalog,pg_temp",
    );
    assert.equal(
      (
        await db.query<{ temp: boolean }>(
          "SELECT has_database_privilege(current_user,current_database(),'TEMP') AS temp",
        )
      ).rows[0]?.temp,
      true,
    );
    // A compromised SQL caller really can create temporary relations. Never claim denial.
    await db.exec(
      "CREATE TEMP TABLE properties(id uuid); CREATE TEMP TABLE company_memberships(id uuid); CREATE TEMP TABLE context_keys(secret bytea); CREATE TEMP TABLE session(id text); CREATE TEMP TABLE audit_events(id uuid); CREATE TEMP TABLE pg_roles(rolname text); CREATE FUNCTION pg_temp.authorize(uuid,uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT true$$; CREATE DOMAIN pg_temp.uuid AS text",
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT count(*)::int n FROM public.properties",
        )
      ).rows[0]?.n,
      0,
      "Unsigned context must not expose real records",
    );
    const tx = (
      await db.query<{ pid: number; xid: string }>(
        "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
      )
    ).rows[0]!;
    const envelope = signContext(
      principal,
      { companyId: fixtureId(1), permission: "property.read" },
      tx,
      { keyId: "test", key, database: "postgres", lifetimeSeconds: 30 },
    );
    await db.query<Record<string, unknown>>(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [envelope.payload, envelope.mac],
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_security.authorize($1::uuid,$2::uuid,'property.read') allowed",
          [fixtureId(1), fixtureId(20)],
        )
      ).rows[0]?.allowed,
      true,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_security.authorize($1::uuid,$2::uuid,'property.read') allowed",
          [fixtureId(2), fixtureId(23)],
        )
      ).rows[0]?.allowed,
      false,
    );
    assert.ok(
      Number(
        (
          await db.query<Record<string, unknown>>(
            "SELECT count(*)::int n FROM public.properties",
          )
        ).rows[0]?.n,
      ) > 0,
      "Qualified real hierarchy is unaffected by fake temp tables",
    );
    const writeEnvelope = signContext(
      principal,
      { companyId: fixtureId(1), permission: "property.create" },
      tx,
      { keyId: "test", key, database: "postgres", lifetimeSeconds: 30 },
    );
    await db.query(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [writeEnvelope.payload, writeEnvelope.mac],
    );
    await db.exec("SAVEPOINT audit_check");
    await assert.rejects(
      db.query("SELECT unitrally_buildings.mutate($1::jsonb)", [
        JSON.stringify({
          companyId: fixtureId(1),
          propertyId: fixtureId(80),
          id: fixtureId(80),
          kind: "building",
          operation: "create",
          expectedVersion: 0,
          fields: { name: "Synthetic TEMP audit attempt" },
        }),
      ]),
      /synthetic audit guard/,
    );
    await db.exec("ROLLBACK TO audit_check");
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT count(*)::int n FROM public.properties WHERE id=$1",
          [fixtureId(80)],
        )
      ).rows[0]?.n,
      0,
    );
    const evidence = (await db.query<Record<string, unknown>>(runtimeRoleCheck))
      .rows;
    assert.throws(
      () => assertRetainedTempRole(evidence, "unitrally_runtime"),
      "Tainted checkout still fails ownership/schema evidence",
    );
    await db.exec("SAVEPOINT denied");
    await assert.rejects(
      db.query<Record<string, unknown>>(
        "SELECT secret FROM unitrally_security.context_keys",
      ),
    );
    await db.exec("ROLLBACK TO denied");
    await assert.rejects(
      db.query<Record<string, unknown>>(
        "INSERT INTO public.properties(company_id,name) VALUES($1,'Synthetic forbidden')",
        [fixtureId(1)],
      ),
    );
    await db.exec("ROLLBACK TO denied");
    await assert.rejects(
      db.query<Record<string, unknown>>("SET ROLE unitrally_policy_owner"),
    );
    await db.exec("ROLLBACK; BEGIN; SET LOCAL search_path=pg_catalog,pg_temp");
    await db.query(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [envelope.payload, envelope.mac],
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_security.authorize($1::uuid,$2::uuid,'property.read') allowed",
          [fixtureId(1), fixtureId(20)],
        )
      ).rows[0]?.allowed,
      false,
      "Old signed context cannot survive pooled transaction reuse",
    );
    await db.exec("ROLLBACK; RESET SESSION AUTHORIZATION");
    assert.deepEqual(
      (
        await db.query<Record<string, unknown>>(
          "SELECT datacl::text FROM pg_database WHERE datname=current_database()",
        )
      ).rows,
      acl.rows,
    );
  } finally {
    await db.close();
  }
});
