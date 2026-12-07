import { z } from "zod";

const ownership = z
  .object({
    owner: z.string(),
    catalog: z.string(),
    database: z.string(),
    count: z.number().int().nonnegative(),
  })
  .strict();
const acl = z
  .object({
    object: z.enum(["database", "schema"]),
    name: z.string(),
    grantee: z.string(),
    grantor: z.string(),
    privilege: z.string(),
    grantable: z.boolean(),
  })
  .strict();
const defaults = z
  .object({
    creator: z.string(),
    schema: z.string().nullable(),
    kind: z.string(),
    grantee: z.string(),
    grantor: z.string(),
    privilege: z.string(),
    grantable: z.boolean(),
  })
  .strict();
const snapshot = z
  .object({
    database: z.literal("neondb"),
    migrationOwner: z.literal("neondb_owner"),
    publicSchemaOwner: z.literal("pg_database_owner"),
    ownership: z.array(ownership),
    acl: z.array(acl),
    defaults: z.array(defaults),
    runtimeFlags: z
      .object({
        login: z.literal(false),
        bypass: z.literal(false),
        inherits: z.literal(false),
        superuser: z.literal(false),
        createRole: z.literal(false),
        createDatabase: z.literal(false),
        replication: z.literal(false),
      })
      .strict(),
    // Full role/membership/settings inventories are canonical JSON, not omitted summary counts.
    roleInventory: z.string().min(2),
    membershipInventory: z.string().min(2),
    settingsInventory: z.literal("[]"),
    runtimeTemp: z.boolean(),
    applicationObjects: z.literal(0),
  })
  .strict();
export type PackageASnapshot = z.infer<typeof snapshot>;
const canonical = (rows: unknown[]) =>
  JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
const equal = (a: unknown[], b: unknown[], reason: string) => {
  if (canonical(a) !== canonical(b))
    throw new Error("Package A verification denied: " + reason);
};
/** Offline/testable verifier for Package A ONLY on the reviewed empty DB, not future migrations. */
export function assertPackageADelta(before: unknown, after: unknown) {
  const b = snapshot.parse(before),
    a = snapshot.parse(after);
  for (const state of [b, a]) {
    const roleRows = z
      .array(
        z
          .object({
            rolname: z.string(),
            rolsuper: z.boolean(),
            rolinherit: z.boolean(),
            rolcreaterole: z.boolean(),
            rolcreatedb: z.boolean(),
            rolcanlogin: z.boolean(),
            rolreplication: z.boolean(),
            rolbypassrls: z.boolean(),
          })
          .passthrough(),
      )
      .parse(JSON.parse(state.roleInventory));
    const runtime = roleRows.filter(
      (row) => row.rolname === "unitrally_runtime",
    );
    const runtimeRole = runtime[0];
    if (
      !runtimeRole ||
      runtime.length !== 1 ||
      [
        "rolsuper",
        "rolinherit",
        "rolcreaterole",
        "rolcreatedb",
        "rolcanlogin",
        "rolreplication",
        "rolbypassrls",
      ].some((key) => runtimeRole[key] !== false)
    )
      throw new Error(
        "Package A verification denied: elevated or ambiguous runtime inventory",
      );
    const grants = z
      .array(
        z
          .object({
            role: z.string(),
            member: z.string(),
            grantor: z.string(),
            admin_option: z.boolean(),
            inherit_option: z.boolean(),
            set_option: z.boolean(),
          })
          .strict(),
      )
      .parse(JSON.parse(state.membershipInventory));
    equal(
      grants.filter((g) => g.member === "unitrally_runtime"),
      [],
      "runtime outgoing membership",
    );
    equal(
      grants.filter((g) => g.role === "unitrally_runtime"),
      [
        {
          role: "unitrally_runtime",
          member: "neondb_owner",
          grantor: "cloud_admin",
          admin_option: true,
          inherit_option: false,
          set_option: false,
        },
      ],
      "runtime incoming membership",
    );
  }
  if (
    a.roleInventory !== b.roleInventory ||
    a.membershipInventory !== b.membershipInventory ||
    a.runtimeTemp !== b.runtimeTemp
  )
    throw new Error(
      "Package A verification denied: roles/memberships/TEMP drift",
    );
  const isAppDefault = (d: z.infer<typeof defaults>) =>
    d.creator === "neondb_owner";
  equal(
    b.defaults.filter(isAppDefault),
    [],
    "unexpected pre-application defaults",
  );
  equal(
    a.defaults.filter(isAppDefault),
    [
      {
        creator: "neondb_owner",
        schema: null,
        kind: "T",
        grantee: "neondb_owner",
        grantor: "neondb_owner",
        privilege: "USAGE",
        grantable: false,
      },
      {
        creator: "neondb_owner",
        schema: null,
        kind: "f",
        grantee: "neondb_owner",
        grantor: "neondb_owner",
        privilege: "EXECUTE",
        grantable: false,
      },
    ],
    "application default delta",
  );
  equal(
    a.defaults.filter((d) => !isAppDefault(d)),
    b.defaults.filter((d) => !isAppDefault(d)),
    "provider defaults drift",
  );
  const expectedDefaultOwner = (o: z.infer<typeof ownership>) =>
    o.owner === "neondb_owner" &&
    o.catalog === "pg_default_acl" &&
    o.database === "neondb";
  equal(
    b.ownership.filter(expectedDefaultOwner),
    [],
    "unexpected pre-default ownership",
  );
  equal(
    a.ownership.filter(expectedDefaultOwner),
    [
      {
        owner: "neondb_owner",
        catalog: "pg_default_acl",
        database: "neondb",
        count: 2,
      },
    ],
    "default ACL ownership",
  );
  equal(
    a.ownership.filter((o) => !expectedDefaultOwner(o)),
    b.ownership.filter((o) => !expectedDefaultOwner(o)),
    "other ownership drift",
  );
  equal(
    b.acl.filter((d) => d.grantee === "unitrally_runtime"),
    [],
    "unexpected pre-runtime ACL",
  );
  equal(
    a.acl.filter((d) => d.grantee === "unitrally_runtime"),
    [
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
    ],
    "runtime grant/scope/grantor",
  );
  equal(
    a.acl.filter((d) => d.grantee !== "unitrally_runtime"),
    b.acl.filter((d) => d.grantee !== "unitrally_runtime"),
    "non-runtime ACL drift",
  );
}
