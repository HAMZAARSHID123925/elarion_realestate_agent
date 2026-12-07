import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { signContext } from "../../src/server/auth/identity-context";
import { permissionKeys } from "../../src/server/auth/permission-contract";
import { createPostgresBuildingRepository } from "../../src/server/buildings/postgres-repository";
import { createBuildingService } from "../../src/server/buildings/service";
import {
  fieldsSchema,
  mutationSchema,
  querySchema,
  type BuildingRecord,
  type EntityKind,
} from "../../src/lib/buildings/contracts";

const id = (n: number) =>
  `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("building contracts reject incomplete scope, unsafe area, identifiers and stale-create versions", () => {
  const c = {
    companyId: id(1),
    propertyId: id(10),
    id: id(50),
    kind: "unit",
    operation: "create",
    expectedVersion: 0,
    fields: { name: "A1", floorId: id(20) },
  };
  assert.ok(mutationSchema.safeParse(c).success);
  for (const fields of [
    { name: "A1" },
    { name: "A1", floorId: id(20), area: Infinity, areaUnit: "sq ft" },
    { name: "A1", floorId: id(20), area: 20 },
    { name: "A\t1", floorId: id(20) },
  ])
    assert.equal(mutationSchema.safeParse({ ...c, fields }).success, false);
  assert.equal(
    mutationSchema.safeParse({ ...c, expectedVersion: 1 }).success,
    false,
  );
  assert.equal(
    querySchema.safeParse({ companyId: id(1), kind: "unit" }).success,
    false,
  );
  assert.equal(
    querySchema.safeParse({ companyId: id(1), kind: "building", pageSize: 100 })
      .success,
    false,
  );
});

test("actual Building RPC SQL under non-superuser operator and restricted runtime (offline PG18.6)", async (t) => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner;",
    );
    for (const m of loadPackage().migrations) await db.exec(m.sql);
    for (const name of [
      "milestone2-security-candidate.sql",
      "milestone2b-invitation-candidate.sql",
      "milestone-a-onboarding-candidate.sql",
      "milestone-b-buildings-candidate.sql",
    ]) {
      // Only Neon identity/approval gate is removed for the synthetic embedded DB.
      // Real SQL, owner attributes, FORCE RLS and grants remain under test.
      await db.exec(
        readFileSync(
          new URL("../../docs/02-management/security/" + name, import.meta.url),
          "utf8",
        )
          .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
          .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
      );
    }
    await db.exec("RESET ROLE");
    const key = Buffer.alloc(32, 25);
    await db.query(
      "INSERT INTO unitrally_security.context_keys VALUES('test',$1,now()-interval '1 hour',now()+interval '1 hour',60)",
      [key],
    );
    await db.exec(`INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES('admin','Synthetic admin','admin@example.invalid',true),('manager','Synthetic manager','manager@example.invalid',true);
      INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) SELECT id||'-session',id,id||'-synthetic',now()+interval '1 hour' FROM unitrally_auth."user";
      INSERT INTO public.companies(id,name) VALUES('${id(1)}','Synthetic A'),('${id(2)}','Synthetic B');
      INSERT INTO public.profiles(id,auth_subject,auth_issuer,display_name) VALUES('${id(3)}','admin','unitrally:better-auth','Synthetic admin'),('${id(4)}','manager','unitrally:better-auth','Synthetic manager');
      INSERT INTO public.company_memberships(id,company_id,user_id,valid_from) VALUES('${id(5)}','${id(1)}','${id(3)}',now()-interval '1 hour'),('${id(6)}','${id(1)}','${id(4)}',now()-interval '1 hour');
      INSERT INTO public.roles(id,company_id,name) VALUES('${id(7)}','${id(1)}','Synthetic explicit test role');`);
    for (const permission of permissionKeys.filter((p) =>
      /^(property|unit)\./.test(p),
    )) {
      await db.query(
        "INSERT INTO public.permissions(key,catalog_version,description) VALUES($1,1,'Synthetic test permission')",
        [permission],
      );
      await db.query(
        "INSERT INTO public.role_permissions(company_id,role_id,permission_key) VALUES($1,$2,$3)",
        [id(1), id(7), permission],
      );
    }
    await db.exec(
      `INSERT INTO public.membership_roles(id,company_id,membership_id,role_id,scope_type,granted_by,valid_from) VALUES('${id(8)}','${id(1)}','${id(5)}','${id(7)}','company','${id(3)}',now()-interval '1 hour');`,
    );
    const principal = async (subject: string) =>
      resolvePrincipal(
        async () => ({
          user: {
            id: subject,
            email: subject + "@example.invalid",
            emailVerified: true,
          },
          session: {
            id: subject + "-session",
            userId: subject,
            expiresAt: new Date(Date.now() + 3600000),
          },
        }),
        new Headers(),
      );
    const releases: boolean[] = [];
    let lease = Promise.resolve();
    const connection = {
      context: {
        keyId: "test",
        key,
        lifetimeSeconds: 30,
        database: "postgres",
      },
      acquire: async () => {
        // Embedded PG has one backend: concurrent callers queue at checkout.
        // This tests transaction ownership, not independent PG lock scheduling.
        const previous = lease;
        let releaseLease!: () => void;
        lease = new Promise<void>((resolve) => {
          releaseLease = resolve;
        });
        await previous;
        return {
          query: async (sql: string, values?: unknown[]) => ({
            rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
          }),
          release: (destroy?: boolean) => {
            releases.push(!!destroy);
            releaseLease();
          },
        };
      },
      verify: async () => {
        assert.equal(
          (await db.query<{ r: string }>("SELECT current_user AS r")).rows[0]
            ?.r,
          "unitrally_runtime",
        );
      },
    };
    const admin = createBuildingService(
      createPostgresBuildingRepository(connection, await principal("admin")),
    );
    const manager = createBuildingService(
      createPostgresBuildingRepository(connection, await principal("manager")),
    );
    const create = (
      kind: EntityKind,
      n: number,
      property: number,
      name: string,
      extra = {},
    ) => ({
      companyId: id(1),
      propertyId: id(property),
      id: id(n),
      kind,
      operation: "create",
      expectedVersion: 0,
      fields: { name, ...extra },
    });
    const change = (
      r: BuildingRecord,
      operation: "update" | "archive" | "restore",
      extra = {},
    ) => ({
      companyId: r.companyId,
      propertyId: r.propertyId,
      id: r.id,
      kind: r.kind,
      operation,
      expectedVersion: r.version,
      fields: r.fields,
      ...extra,
    });
    const list = (kind: EntityKind, extra = {}) => ({
      companyId: id(1),
      kind,
      ...extra,
    });
    await db.exec("SET ROLE unitrally_runtime");
    let building: BuildingRecord, floor: BuildingRecord, unit: BuildingRecord;
    await t.test(
      "authorized building details/edit, optional block, mandatory floor; property grants never become company grants",
      async () => {
        building = await admin.mutate(
          create("building", 10, 10, "Synthetic Karachi Residence", {
            location: "Synthetic Karachi",
          }),
        );
        await admin.mutate(
          create("building", 11, 11, "Synthetic Lahore Residence"),
        );
        await db.exec("RESET ROLE");
        await db.exec(
          `INSERT INTO public.membership_roles(id,company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from) VALUES('${id(9)}','${id(1)}','${id(6)}','${id(7)}','property','${id(10)}','${id(3)}',now()-interval '1 hour');`,
        );
        await db.exec("SET ROLE unitrally_runtime");
        await assert.rejects(
          manager.mutate(create("building", 12, 12, "Escalation")),
        );
        await assert.rejects(
          manager.mutate(create("block", 19, 11, "Foreign property")),
        );
        building = await manager.mutate(
          change(building, "update", {
            fields: { ...building.fields, name: "Synthetic Karachi Updated" },
          }),
        );
        const page = await manager.list(list("building"));
        assert.deepEqual(
          page.items.map((r) => r.id),
          [id(10)],
        );
        assert.equal(page.canCreate, false);
        await admin.mutate(create("block", 15, 10, "West"));
        floor = await admin.mutate(create("floor", 20, 10, "Ground"));
        await admin.mutate(
          create("floor", 21, 10, "First", { blockId: id(15), levelNumber: 1 }),
        );
        unit = await admin.mutate(
          create("unit", 30, 10, " A-01 ", {
            floorId: id(20),
            area: 900,
            areaUnit: "sq ft",
          }),
        );
        await assert.rejects(
          admin.mutate(
            create("floor", 22, 11, "Foreign block", { blockId: id(15) }),
          ),
        );
        await assert.rejects(
          admin.mutate(
            create("unit", 31, 11, "Foreign floor", { floorId: id(20) }),
          ),
        );
        assert.equal(
          (await admin.list(list("unit", { propertyId: id(10), id: unit.id })))
            .items[0]?.version,
          1,
        );
      },
    );
    await t.test(
      "normalized building-wide uniqueness, stale writes, finite area, tenant spoof denial",
      async () => {
        await assert.rejects(
          admin.mutate(
            create("unit", 31, 10, "\u00a0a-01\t", { floorId: id(21) }),
          ),
        );
        await assert.rejects(
          admin.mutate({ ...change(building, "update"), expectedVersion: 1 }),
        );
        await assert.rejects(
          admin.mutate({
            ...create("block", 40, 10, "Spoof"),
            companyId: id(2),
          }),
        );
        assert.equal(
          (await admin.list({ ...list("building"), companyId: id(2) })).total,
          0,
        );
        // Bypass TS request parser: SQL constraints still protect invariants.
        const repository = createPostgresBuildingRepository(
          connection,
          await principal("admin"),
        );
        const unsafe = mutationSchema.parse(
          create("unit", 31, 10, "B01", { floorId: id(20) }),
        );
        unsafe.fields = {
          ...fieldsSchema.parse(unsafe.fields),
          area: 0,
          areaUnit: "sq ft",
        };
        await assert.rejects(repository.mutate(unsafe));
        assert.equal(
          (await admin.list(list("unit", { propertyId: id(10) }))).total,
          1,
        );
      },
    );
    await t.test(
      "archive blocks descendants; restore conflicts with reused identifiers and requires active ancestors",
      async () => {
        await assert.rejects(
          admin.mutate(change(building, "archive", { reason: "Synthetic" })),
        );
        unit = await admin.mutate(
          change(unit, "archive", { reason: "Synthetic retirement" }),
        );
        const replacement = await admin.mutate(
          create("unit", 32, 10, "a-01", { floorId: id(21) }),
        );
        await assert.rejects(admin.mutate(change(unit, "restore")));
        await admin.mutate(
          change(replacement, "archive", { reason: "Synthetic" }),
        );
        floor = await admin.mutate(
          change(floor, "archive", { reason: "Synthetic" }),
        );
        await assert.rejects(admin.mutate(change(unit, "restore")));
        floor = await admin.mutate(change(floor, "restore"));
        unit = await admin.mutate(change(unit, "restore"));
        assert.equal(unit.version, 3);
        const other = (await admin.list(list("building", { id: id(11) })))
          .items[0]!;
        const archived = await admin.mutate(
          change(other, "archive", { reason: "Synthetic" }),
        );
        assert.equal(
          (await admin.mutate(change(archived, "restore"))).archivedAt,
          null,
        );
        await assert.rejects(
          admin.mutate(
            change(floor, "update", {
              fields: { ...floor.fields, blockId: id(15) },
            }),
          ),
        );
      },
    );
    await t.test(
      "literal search, stable pagination, archived filters, immediate membership revocation on reused checkout",
      async () => {
        assert.equal(
          (await manager.list(list("building", { search: "Lahore" }))).total,
          0,
        );
        assert.equal(
          (await admin.list(list("building", { search: "%" }))).total,
          0,
        );
        const a = await admin.list(list("building", { pageSize: 1, page: 1 }));
        const b = await admin.list(list("building", { pageSize: 1, page: 2 }));
        assert.equal(a.total, 2);
        assert.notEqual(a.items[0]?.id, b.items[0]?.id);
        assert.equal(
          (
            await admin.list(
              list("unit", { propertyId: id(10), status: "archived" }),
            )
          ).total,
          1,
        );
        await db.exec("RESET ROLE");
        await db.exec(
          `UPDATE public.company_memberships SET revoked_at=now() WHERE id='${id(6)}';`,
        );
        await db.exec("SET ROLE unitrally_runtime");
        await assert.rejects(manager.mutate(change(building, "update")));
        assert.equal((await manager.list(list("building"))).total, 0);
        assert.equal((await admin.list(list("building"))).total, 2);
      },
    );
    await t.test(
      "concurrent callers admit one normalized unit and one expected-version update (single-backend checkout queue)",
      async () => {
        const results = await Promise.allSettled([
          admin.mutate(create("unit", 34, 10, "Race-01", { floorId: id(20) })),
          admin.mutate(
            create("unit", 35, 10, " race-01 ", { floorId: id(21) }),
          ),
        ]);
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        assert.equal(results.filter((r) => r.status === "rejected").length, 1);
        const edits = await Promise.allSettled([
          admin.mutate(
            change(building, "update", {
              fields: { ...building.fields, name: "Synthetic concurrent A" },
            }),
          ),
          admin.mutate(
            change(building, "update", {
              fields: { ...building.fields, name: "Synthetic concurrent B" },
            }),
          ),
        ]);
        assert.equal(edits.filter((r) => r.status === "fulfilled").length, 1);
        const winner = edits.find((r) => r.status === "fulfilled");
        assert.ok(winner?.status === "fulfilled");
        building = winner.value;
      },
    );
    await t.test(
      "database rejects NULL discriminator even with a correctly signed property-create purpose",
      async () => {
        const client = await connection.acquire();
        try {
          await client.query("BEGIN");
          const binding = (
            await client.query(
              "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
            )
          ).rows[0]!;
          const signed = signContext(
            await principal("admin"),
            { companyId: id(1), permission: "property.create" },
            { pid: Number(binding.pid), xid: String(binding.xid) },
            connection.context,
          );
          await client.query(
            "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
            [signed.payload, signed.mac],
          );
          await assert.rejects(
            client.query("SELECT unitrally_buildings.mutate($1::jsonb)", [
              JSON.stringify({
                ...create("unit", 38, 10, "Must not create", {
                  floorId: id(20),
                }),
                kind: null,
              }),
            ]),
            /Invalid command/,
          );
        } finally {
          await client.query("ROLLBACK");
          client.release(true);
        }
      },
    );
    await t.test(
      "expiry during a statement wait cannot authorize a later mutation",
      async () => {
        await db.exec(
          "RESET ROLE; CREATE FUNCTION public.synthetic_delayed_building_write(q jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$ BEGIN PERFORM pg_sleep(1.2); RETURN unitrally_buildings.mutate(q); END $$; SET ROLE unitrally_runtime;",
        );
        const client = await connection.acquire();
        try {
          await client.query("BEGIN");
          const binding = (
            await client.query(
              "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
            )
          ).rows[0]!;
          const signed = signContext(
            await principal("admin"),
            { companyId: id(1), permission: "property.update" },
            { pid: Number(binding.pid), xid: String(binding.xid) },
            { ...connection.context, lifetimeSeconds: 1 },
          );
          await client.query(
            "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
            [signed.payload, signed.mac],
          );
          await assert.rejects(
            client.query(
              "SELECT public.synthetic_delayed_building_write($1::jsonb)",
              [
                JSON.stringify(
                  mutationSchema.parse(
                    change(building, "update", {
                      fields: { ...building.fields, name: "Expired write" },
                    }),
                  ),
                ),
              ],
            ),
            (error: unknown) =>
              typeof error === "object" &&
              error !== null &&
              "code" in error &&
              error.code === "42501",
          );
        } finally {
          await client.query("ROLLBACK");
          client.release(true);
        }
        assert.equal(
          (await admin.list(list("building", { id: building.id }))).items[0]
            ?.fields.name,
          building.fields.name,
        );
      },
    );
    await t.test(
      "audit failure rolls back business mutation; helper boundaries preserve FORCE RLS and deny raw DML",
      async () => {
        await db.exec("RESET ROLE");
        const count = (
          await db.query<{ n: number }>(
            "SELECT count(*)::integer n FROM public.audit_events",
          )
        ).rows[0]!.n;
        assert.ok(count >= 12);
        const audit = (
          await db.query<{
            metadata: {
              before: { fields: { name: string } };
              after: { fields: { name: string } };
            };
          }>(
            "SELECT metadata FROM public.audit_events WHERE entity_id=$1 AND action='building.update' ORDER BY occurred_at DESC LIMIT 1",
            [building.id],
          )
        ).rows[0]!.metadata;
        assert.ok(audit.before.fields.name.startsWith("Synthetic"));
        assert.equal(audit.after.fields.name, building.fields.name);
        assert.equal("location" in audit.before.fields, false);
        assert.equal("location" in audit.after.fields, false);
        await db.exec(
          "CREATE FUNCTION public.synthetic_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic failure'; END $$; CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.synthetic_audit_failure(); SET ROLE unitrally_runtime;",
        );
        await assert.rejects(
          admin.mutate(
            change(building, "update", {
              fields: { ...building.fields, name: "Must roll back" },
            }),
          ),
        );
        assert.equal(
          (await admin.list(list("building", { id: building.id }))).items[0]
            ?.fields.name,
          building.fields.name,
        );
        await assert.rejects(
          db.exec("UPDATE public.properties SET name='Raw write'"),
        );
        await assert.rejects(
          db.exec(`SELECT unitrally_buildings.records('${id(1)}','building')`),
        );
        await assert.rejects(
          db.exec(
            `SELECT unitrally_buildings.allowed('${id(1)}',NULL,'property.create')`,
          ),
        );
        await db.exec("RESET ROLE");
        assert.equal(
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::integer n FROM public.audit_events",
            )
          ).rows[0]?.n,
          count,
        );
        assert.equal(
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::integer n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('properties','blocks','floors','units') AND c.relrowsecurity AND c.relforcerowsecurity",
            )
          ).rows[0]?.n,
          4,
        );
        assert.ok(releases.includes(true));
        assert.ok(releases.includes(false));
      },
    );
  } finally {
    await db.close();
  }
});
