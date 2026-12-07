import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import {
  isPermissionKey,
  permitsDelegation,
  permissionKeys,
  type DelegationEvidence,
} from "../../src/server/auth/permission-contract";
const migration = (name: string) =>
  readFileSync(new URL("../../db/migrations/" + name, import.meta.url), "utf8");
const ddl = migration("0000_p1_foundation_candidate.sql");
const security = migration("0001_p1_security_deny_candidate.sql");
const companyA = "00000000-0000-4000-8000-000000000001",
  companyB = "00000000-0000-4000-8000-000000000002";
const buildingA = "00000000-0000-4000-8000-000000000011",
  buildingB = "00000000-0000-4000-8000-000000000012";
const floorA = "00000000-0000-4000-8000-000000000021";
async function fixture() {
  const db = new PGlite({ extensions: { btree_gist } }); // In-memory only.
  await db.exec(
    "CREATE ROLE unitrally_runtime NOLOGIN NOSUPERUSER NOBYPASSRLS",
  );
  await db.exec("BEGIN");
  await db.exec(ddl);
  await db.exec(security);
  await db.exec("COMMIT");
  await db.exec(`INSERT INTO companies(id,name) VALUES ('${companyA}','Synthetic A'),('${companyB}','Synthetic B');
 INSERT INTO properties(id,company_id,name) VALUES ('${buildingA}','${companyA}','Demo A'),('${buildingB}','${companyB}','Demo B');
 INSERT INTO floors(id,company_id,property_id,label) VALUES ('${floorA}','${companyA}','${buildingA}','Ground');`);
  return db;
}
const rejectsCode = async (promise: Promise<unknown>, code: string) =>
  assert.rejects(
    promise,
    (e: unknown) =>
      !!e && typeof e === "object" && "code" in e && e.code === code,
  );

test("embedded migrations enforce composite tenant FKs, mandatory floors and normalized uniqueness", async () => {
  const db = await fixture();
  try {
    await rejectsCode(
      db.exec(
        `INSERT INTO floors(company_id,property_id,label) VALUES ('${companyB}','${buildingA}','Foreign')`,
      ),
      "23503",
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO units(company_id,property_id,unit_number) VALUES ('${companyA}','${buildingA}','101')`,
      ),
      "23502",
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ('${companyB}','${buildingB}','${floorA}','101')`,
      ),
      "23503",
    );
    await db.exec(
      `INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ('${companyA}','${buildingA}','${floorA}',' A-01 ')`,
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ('${companyA}','${buildingA}','${floorA}','a-01')`,
      ),
      "23505",
    );
    await db.exec(
      `UPDATE units SET archived_at=now(); INSERT INTO units(company_id,property_id,floor_id,unit_number) VALUES ('${companyA}','${buildingA}','${floorA}','a-01');`,
    );
    await rejectsCode(
      db.exec(
        "UPDATE units SET archived_at=NULL WHERE archived_at IS NOT NULL",
      ),
      "23505",
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO floors(company_id,property_id,label) VALUES ('${companyA}','${buildingA}',' ground ')`,
      ),
      "23505",
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO units(company_id,property_id,floor_id,unit_number,area_unit) VALUES ('${companyA}','${buildingA}','${floorA}','102','sqft')`,
      ),
      "23514",
    );
  } finally {
    await db.close();
  }
});
test("empty-policy FORCE RLS denies granted SELECT; Auth schema and audit stay protected", async () => {
  const db = await fixture();
  try {
    const flags = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth') AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)",
    );
    assert.equal(flags.rows[0]!.count, 0);
    // Local disposable test grants ONLY, never part of candidate migration/Neon execution.
    await db.exec(
      "GRANT USAGE ON SCHEMA public TO unitrally_runtime; GRANT SELECT ON properties TO unitrally_runtime; SET ROLE unitrally_runtime;",
    );
    assert.equal((await db.query("SELECT * FROM properties")).rows.length, 0);
    await rejectsCode(db.exec("SELECT * FROM unitrally_auth.session"), "42501");
    await rejectsCode(
      db.exec("ALTER TABLE properties DISABLE ROW LEVEL SECURITY"),
      "42501",
    );
    await db.exec("RESET ROLE");
    await db.exec(
      `INSERT INTO audit_events(company_id,actor_type,actor_id,action,entity_type,entity_id) VALUES ('${companyA}','operator','synthetic','fixture','company','synthetic');`,
    );
    await rejectsCode(
      db.exec("UPDATE audit_events SET action='forged'"),
      "42501",
    );
    await rejectsCode(db.exec("DELETE FROM audit_events"), "42501");
    await rejectsCode(db.exec("TRUNCATE audit_events"), "42501");
  } finally {
    await db.close();
  }
});
test("schema migration rollback is atomic in disposable embedded PostgreSQL", async () => {
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec("CREATE ROLE unitrally_runtime NOLOGIN; BEGIN");
    await db.exec(ddl);
    await db.exec(security);
    await rejectsCode(
      db.exec("SELECT * FROM deliberately_missing_relation"),
      "42P01",
    );
    await db.exec("ROLLBACK");
    assert.equal(
      (
        await db.query<{ name: string | null }>(
          "SELECT to_regclass('public.companies')::text AS name",
        )
      ).rows[0]!.name,
      null,
    );
  } finally {
    await db.close();
  }
});
test("canonical permission catalog and delegated scope contract fail closed", () => {
  assert.equal(new Set(permissionKeys).size, 19);
  assert.equal(isPermissionKey("reports.view"), false);
  const e: DelegationEvidence = {
    actor: "manager",
    target: "recipient",
    company: "A",
    targetCompany: "A",
    property: "A1",
    delegatedProperty: "A1",
    scope: "property",
    active: true,
    hasDelegationPermission: true,
    targetSuspended: false,
    role: "synthetic-role",
    allowedRoles: ["synthetic-role"],
    currentRolePermissions: ["unit.read"],
    ownPermissions: ["unit.read"],
    ceiling: ["unit.read"],
  };
  assert.equal(permitsDelegation(e), true);
  for (const patch of [
    { target: "manager" },
    { targetCompany: "B" },
    { property: "A2" },
    { scope: "company" as const },
    { active: false },
    { hasDelegationPermission: false },
    { targetSuspended: true },
    { ceiling: [] },
    { ownPermissions: [] },
    { currentRolePermissions: ["company.roles.manage"] },
    { currentRolePermissions: ["property.access.delegate"] },
    { currentRolePermissions: ["unknown.permission"] },
  ])
    assert.equal(permitsDelegation({ ...e, ...patch }), false);
});

test("access and invitation tables reject cross-tenant grants, invalid scopes and token replays", async () => {
  const db = await fixture();
  try {
    await db.exec(`INSERT INTO unitrally_auth."user"(id,name,email) VALUES ('auth-demo','Synthetic','staff@example.invalid');
      INSERT INTO profiles(id,auth_issuer,auth_subject,display_name) VALUES ('00000000-0000-4000-8000-000000000031','unitrally-better-auth','auth-demo','Synthetic');
      INSERT INTO company_memberships(id,company_id,user_id,valid_from) VALUES ('00000000-0000-4000-8000-000000000041','${companyA}','00000000-0000-4000-8000-000000000031',now());
      INSERT INTO roles(id,company_id,name) VALUES ('00000000-0000-4000-8000-000000000051','${companyB}','Explicit synthetic role');
      INSERT INTO permissions(key,catalog_version,description) VALUES ('unit.read',1,'Synthetic catalog fixture');`);
    await rejectsCode(
      db.exec(
        `INSERT INTO role_permissions(company_id,role_id,permission_key) VALUES ('${companyA}','00000000-0000-4000-8000-000000000051','unit.read')`,
      ),
      "23503",
    );
    await rejectsCode(
      db.exec(
        `INSERT INTO membership_roles(company_id,membership_id,role_id,scope_type,granted_by,valid_from) VALUES ('${companyA}','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000051','property','00000000-0000-4000-8000-000000000031',now())`,
      ),
      "23514",
    );
    const invite = `INSERT INTO invitations(company_id,inviter_membership_id,recipient_email,token_digest,dedupe_key,expires_at) VALUES ('${companyA}','00000000-0000-4000-8000-000000000041','staff@example.invalid','synthetic-digest','synthetic-dedupe',now()+interval '1 hour')`;
    await db.exec(invite);
    await rejectsCode(db.exec(invite), "23505");
    await rejectsCode(
      db.exec("UPDATE invitations SET consumed_at=now()"),
      "23514",
    );
    await rejectsCode(
      db.exec(
        "INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ('s','missing-user','synthetic-token',now())",
      ),
      "23503",
    );
  } finally {
    await db.close();
  }
});
