import test from "node:test";
import assert from "node:assert/strict";
import {
  assertPackageADelta,
  type PackageASnapshot,
} from "../../src/lib/db/package-a-verification";

function snapshots() {
  const before: PackageASnapshot = {
    database: "neondb",
    migrationOwner: "neondb_owner",
    publicSchemaOwner: "pg_database_owner",
    ownership: [
      {
        owner: "neondb_owner",
        catalog: "pg_database",
        database: "neondb",
        count: 1,
      },
    ],
    acl: [
      {
        object: "database",
        name: "neondb",
        grantee: "PUBLIC",
        grantor: "neondb_owner",
        privilege: "TEMPORARY",
        grantable: false,
      },
    ],
    defaults: [
      {
        creator: "cloud_admin",
        schema: "public",
        kind: "r",
        grantee: "neon_superuser",
        grantor: "cloud_admin",
        privilege: "SELECT",
        grantable: true,
      },
    ],
    runtimeFlags: {
      login: false,
      bypass: false,
      inherits: false,
      superuser: false,
      createRole: false,
      createDatabase: false,
      replication: false,
    },
    roleInventory: JSON.stringify([
      {
        rolname: "unitrally_runtime",
        rolsuper: false,
        rolinherit: false,
        rolcreaterole: false,
        rolcreatedb: false,
        rolcanlogin: false,
        rolreplication: false,
        rolbypassrls: false,
      },
    ]),
    membershipInventory: JSON.stringify([
      {
        role: "unitrally_runtime",
        member: "neondb_owner",
        grantor: "cloud_admin",
        admin_option: true,
        inherit_option: false,
        set_option: false,
      },
    ]),
    settingsInventory: "[]",
    runtimeTemp: true,
    applicationObjects: 0,
  };
  const after = structuredClone(before);
  after.ownership.push({
    owner: "neondb_owner",
    catalog: "pg_default_acl",
    database: "neondb",
    count: 2,
  });
  after.defaults.push(
    ...(["T", "f"] as const).map((kind) => ({
      creator: "neondb_owner",
      schema: null,
      kind,
      grantee: "neondb_owner",
      grantor: "neondb_owner",
      privilege: kind === "T" ? "USAGE" : "EXECUTE",
      grantable: false,
    })),
  );
  after.acl.push(
    {
      object: "database",
      name: "neondb",
      grantee: "unitrally_runtime",
      grantor: "neondb_owner",
      privilege: "CONNECT",
      grantable: false,
    },
    {
      object: "schema",
      name: "public",
      grantee: "unitrally_runtime",
      grantor: "pg_database_owner",
      privilege: "USAGE",
      grantable: false,
    },
  );
  return { before, after };
}
test("Package A accepts only expected default-ACL ownership and actual schema-owner grantor", () => {
  const { before, after } = snapshots();
  assert.doesNotThrow(() => assertPackageADelta(before, after));
  after.acl.reverse();
  after.defaults.reverse();
  assert.doesNotThrow(() => assertPackageADelta(before, after));
});
test("Package A still denies ownership, grantor, grant-option, PUBLIC and provider drift", () => {
  const changes: ((s: PackageASnapshot) => void)[] = [
    (s) => {
      s.ownership[1]!.owner = "unitrally_runtime";
    },
    (s) => {
      s.ownership[1]!.count = 3;
    },
    (s) => {
      s.acl.at(-1)!.grantor = "cloud_admin";
    },
    (s) => {
      s.acl.at(-1)!.grantable = true;
    },
    (s) => {
      s.acl.at(-1)!.privilege = "CREATE";
    },
    (s) => {
      s.acl.shift();
    },
    (s) => {
      s.defaults[0]!.privilege = "TRUNCATE";
    },
    (s) => {
      s.defaults.at(-1)!.grantee = "PUBLIC";
    },
    (s) => {
      s.runtimeTemp = false;
    },
    (s) => {
      s.roleInventory = s.roleInventory.replace(
        '"rolbypassrls":false',
        '"rolbypassrls":true',
      );
    },
    (s) => {
      s.membershipInventory = "[]";
    },
  ];
  for (const mutate of changes) {
    const { before, after } = snapshots();
    mutate(after);
    assert.throws(() => assertPackageADelta(before, after));
  }
  assert.throws(() => assertPackageADelta({}, {}));
});
