import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import {
  commandSchema,
  dateOnly,
  metrics,
  type OccupancyCommand,
} from "../../src/lib/occupancy/contracts";
import { createLocalOccupancyRepository } from "../../src/lib/occupancy/local-repository";
import {
  occupancyFixtures,
  demoId as id,
  demoCompany as companyId,
  demoProperty as propertyId,
  demoOccupancyScope,
} from "../../src/lib/demo/occupancy";
import { createOccupancyService } from "../../src/server/occupancy/service";
import {
  createPreparedPostgresOccupancyRepository,
  type Phase2UnitOfWork,
} from "../../src/server/occupancy/postgres-repository";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
const base = (n: number, revision = 0) => ({
  companyId,
  propertyId,
  requestId: id(n),
  expectedRevision: revision,
});
const input = (
  n: number,
  revision = 0,
): Extract<OccupancyCommand, { operation: "move-in" }> => ({
  ...base(n, revision),
  operation: "move-in",
  id: id(n + 100),
  unitId: id(21),
  personIds: [id(10), id(11)],
  primaryPersonId: id(10),
  start: "2026-03-01",
});
test("Phase 2 one-household rule: concurrent duplicates, replay, history and exact dashboard counts", async () => {
  const r = createLocalOccupancyRepository(
    occupancyFixtures(),
    demoOccupancyScope,
  );
  const outcomes = await Promise.allSettled([
    r.mutate(input(50)),
    r.mutate(input(51)),
  ]);
  assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
  await r.mutate(input(50)); // Identical retry is idempotent, not another household.
  assert.equal((await r.snapshot(propertyId)).households.length, 2);
  await r.mutate({
    ...base(52, 1),
    operation: "move-out",
    id: id(150),
    end: "2026-04-01",
    reason: "Synthetic move-out",
  });
  await r.mutate({ ...input(53, 2), start: "2026-04-01" }); // Adjacent dates are allowed.
  const s = await r.snapshot(propertyId);
  assert.equal(s.households.length, 3);
  assert.equal(s.movements.length, 3);
  assert.equal(metrics(s, "2026-05-01").occupied, 2);
  assert.equal(metrics(s, "2026-05-01").residents, 2);
  await assert.rejects(
    r.mutate({
      ...base(54, 3),
      operation: "move-out",
      id: id(150),
      end: "2026-05-01",
      reason: "overwrite",
    }),
  );
});
test("Phase 2 denies forged tenant/property, revoked access, wrong members, inactive parents and audit failures", async () => {
  let access = demoOccupancyScope();
  const r = createLocalOccupancyRepository(occupancyFixtures(), () => access);
  await assert.rejects(r.mutate({ ...input(60), companyId: id(999) }));
  access = { ...access, propertyIds: [propertyId] };
  await assert.rejects(r.snapshot(id(3)));
  await assert.rejects(
    r.mutate({ ...input(61), personIds: [id(13)], primaryPersonId: id(13) }),
  );
  await assert.rejects(r.mutate({ ...input(62), personIds: [id(10), id(10)] }));
  const broken = createLocalOccupancyRepository(
    occupancyFixtures(),
    demoOccupancyScope,
    () => {
      throw Error("audit failed");
    },
  );
  await assert.rejects(broken.mutate(input(63)));
  assert.equal((await broken.snapshot(propertyId)).revision, 0);
  assert.equal((await broken.snapshot(propertyId)).households.length, 1);
  access = { ...access, active: false };
  await assert.rejects(r.snapshot(propertyId));
  await assert.rejects(r.mutate(input(64)));
  const f = occupancyFixtures();
  f.units[1]!.active = false;
  await assert.rejects(
    createLocalOccupancyRepository(f, demoOccupancyScope).mutate(input(65)),
  );
});
test("Phase 2 person archive, ownership separation and contact/schema validation", async () => {
  const r = createLocalOccupancyRepository(
    occupancyFixtures(),
    demoOccupancyScope,
  );
  await assert.rejects(
    r.mutate({
      ...base(70),
      operation: "archive-person",
      id: id(10),
      reason: "occupied",
    }),
  );
  await r.mutate({
    ...base(71),
    operation: "save-person",
    id: id(80),
    fields: {
      name: "Synthetic Noor",
      email: "",
      phone: "",
      resident: false,
      owner: true,
    },
  });
  await r.mutate({
    ...base(72, 1),
    operation: "archive-person",
    id: id(80),
    reason: "fixture",
  });
  await r.mutate({ ...base(73, 2), operation: "restore-person", id: id(80) });
  assert.equal(
    (await r.snapshot(propertyId)).people.find((p) => p.id === id(80))
      ?.archived,
    false,
  );
  assert.equal(
    metrics(await r.snapshot(propertyId), "2026-05-01").residents,
    2,
  );
  assert.equal(dateOnly.safeParse("2026-02-30").success, false);
  assert.equal(dateOnly.safeParse("0000-01-01").success, false);
  assert.equal(
    commandSchema.safeParse({ ...input(74), cnic: "not collected" }).success,
    false,
  );
  const bad = {
    snapshot: async () => ({
      ...(await r.snapshot(propertyId)),
      units: [{ ...occupancyFixtures().units[0]!, companyId: id(999) }],
    }),
    mutate: async () => {},
  };
  await assert.rejects(
    createOccupancyService(bad, companyId).snapshot(propertyId),
  );
});
test("Phase 2 candidate preserves P1 history, has nine forced-deny tables and rejects tenant/period conflicts in PostgreSQL", async () => {
  const root = new URL("../../db/phase2-candidates/", import.meta.url),
    candidate = readFileSync(
      new URL("0003_people_occupancy.sql", root),
      "utf8",
    );
  const manifest = JSON.parse(
    readFileSync(new URL("manifest.json", root), "utf8"),
  );
  assert.equal(
    createHash("sha256").update(candidate).digest("hex"),
    manifest.sha256,
  );
  assert.doesNotMatch(
    candidate,
    /DROP TABLE|DISABLE ROW LEVEL|NO FORCE ROW|CREATE ROLE|\bLOGIN\b|INSERT INTO.*permissions/i,
  );
  const db = new PGlite({ extensions: { btree_gist } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOBYPASSRLS; CREATE ROLE unitrally_auth_runtime NOLOGIN NOBYPASSRLS; CREATE ROLE unitrally_mail_runtime NOLOGIN NOBYPASSRLS;",
    );
    for (const m of loadPackage().migrations) await db.exec(m.sql);
    await db.exec(candidate);
    const tables = (
      await db.query<{ n: number }>(
        "SELECT count(*)::int n FROM pg_class WHERE relname IN ('people','person_properties','person_contacts','unit_ownerships','occupancies','occupancy_members','occupancy_movements','occupancy_workspaces','occupancy_requests') AND relrowsecurity AND relforcerowsecurity",
      )
    ).rows;
    assert.equal(tables[0]?.n, 9);
    await db.query(
      "INSERT INTO public.companies(id,name) VALUES($1,'Synthetic A'),($2,'Synthetic B')",
      [companyId, id(900)],
    );
    await db.query(
      "INSERT INTO public.properties(id,company_id,name) VALUES($1,$2,'Synthetic property')",
      [propertyId, companyId],
    );
    await db.query(
      "INSERT INTO public.floors(id,company_id,property_id,label) VALUES($1,$2,$3,'Ground')",
      [id(99), companyId, propertyId],
    );
    await db.query(
      "INSERT INTO public.units(id,company_id,property_id,floor_id,unit_number) VALUES($1,$2,$3,$4,'A1')",
      [id(20), companyId, propertyId, id(99)],
    );
    for (const personId of [id(10), id(11)]) {
      await db.query(
        "INSERT INTO public.people(id,company_id,full_name,resident,owner) VALUES($1,$2,'Synthetic resident',true,false)",
        [personId, companyId],
      );
      await db.query("INSERT INTO public.person_properties VALUES($1,$2,$3)", [
        companyId,
        propertyId,
        personId,
      ]);
    }
    await assert.rejects(
      db.query("INSERT INTO public.person_properties VALUES($1,$2,$3)", [
        id(900),
        propertyId,
        id(10),
      ]),
    );
    async function household(n: number, start: string) {
      await db.exec("BEGIN");
      try {
        await db.query(
          "INSERT INTO public.occupancies(id,company_id,property_id,unit_id,primary_person_id,start_date) VALUES($1,$2,$3,$4,$5,$6)",
          [id(n), companyId, propertyId, id(20), id(10), start],
        );
        for (const p of [id(10), id(11)])
          await db.query(
            "INSERT INTO public.occupancy_members VALUES($1,$2,$3,$4)",
            [companyId, propertyId, id(n), p],
          );
        await db.exec("COMMIT");
      } catch (e) {
        await db.exec("ROLLBACK");
        throw e;
      }
    }
    await household(40, "2026-02-01");
    await assert.rejects(
      household(41, "2026-03-01"),
      (e) => !!e && typeof e === "object" && "code" in e && e.code === "23P01",
    );
    await assert.rejects(
      db.query(
        "UPDATE public.occupancies SET start_date='2026-01-01' WHERE id=$1",
        [id(40)],
      ),
    );
    await db.query(
      "UPDATE public.occupancies SET end_date='2026-04-01' WHERE id=$1",
      [id(40)],
    );
    await household(42, "2026-04-01");
    await assert.rejects(
      db.query("DELETE FROM public.occupancy_members WHERE occupancy_id=$1", [
        id(40),
      ]),
    );
    // Exercise the actual SQL repository on the isolated fixture only. This is
    // NOT a live module grant or signed/RLS activation provider.
    const principal = await resolvePrincipal(
      async () => ({
        user: {
          id: "synthetic-actor",
          email: "actor@example.invalid",
          emailVerified: true,
        },
        session: {
          id: "synthetic-session",
          userId: "synthetic-actor",
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
      new Headers(),
    );
    let failAudit = false,
      revoked = false;
    const uow: Phase2UnitOfWork = {
      run: async (_principal, property, _operation, work) => {
        if (revoked || property !== propertyId) throw Error("Denied");
        await db.exec("BEGIN; SET LOCAL search_path=pg_catalog,pg_temp");
        try {
          const value = await work({
            client: {
              query: async (sql, values) => ({
                rows: (await db.query<Record<string, unknown>>(sql, values))
                  .rows,
              }),
            },
            scope: demoOccupancyScope(),
            appendAudit: async (event) => {
              if (failAudit) throw Error("Synthetic audit failure");
              await db.query(
                "INSERT INTO public.audit_events(company_id,property_id,actor_type,actor_id,action,entity_type,entity_id) VALUES($1,$2,'synthetic',$3,$4,'phase2-person',$5)",
                [
                  event.companyId,
                  event.propertyId,
                  event.actor,
                  event.action,
                  event.entityId,
                ],
              );
            },
          });
          await db.exec("COMMIT");
          return value;
        } catch (e) {
          await db.exec("ROLLBACK");
          throw e;
        }
      },
    };
    const repository = createPreparedPostgresOccupancyRepository(
      uow,
      principal,
    );
    await repository.mutate({
      ...base(800),
      operation: "save-person",
      id: id(801),
      fields: {
        name: "Synthetic SQL Resident",
        resident: true,
        owner: true,
        email: "sql@example.invalid",
        phone: "",
      },
    });
    assert.equal(
      (await repository.snapshot(propertyId)).people.find(
        (p) => p.id === id(801),
      )?.email,
      "sql@example.invalid",
    );
    // Retry cannot duplicate the person, audit or revision.
    await repository.mutate({
      ...base(800),
      operation: "save-person",
      id: id(801),
      fields: {
        name: "Synthetic SQL Resident",
        resident: true,
        owner: true,
        email: "sql@example.invalid",
        phone: "",
      },
    });
    assert.equal((await repository.snapshot(propertyId)).revision, 1);
    failAudit = true;
    await assert.rejects(
      repository.mutate({
        ...base(802, 1),
        operation: "save-person",
        id: id(803),
        fields: {
          name: "Synthetic rolled back",
          resident: true,
          owner: false,
          email: "",
          phone: "",
        },
      }),
    );
    assert.equal(
      (await repository.snapshot(propertyId)).people.some(
        (p) => p.id === id(803),
      ),
      false,
    );
    assert.equal((await repository.snapshot(propertyId)).revision, 1);
    failAudit = false;
    revoked = true;
    await assert.rejects(repository.snapshot(propertyId));
    revoked = false;
    // Grants in this isolated test still cannot overcome the restrictive deny policy/FORCE RLS.
    await db.exec(
      "GRANT SELECT,INSERT ON public.people TO unitrally_runtime; SET ROLE unitrally_runtime",
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "SELECT count(*)::int n FROM public.people",
        )
      ).rows[0]?.n,
      0,
    );
    await assert.rejects(
      db.query(
        "INSERT INTO public.people(company_id,full_name,resident,owner) VALUES($1,'Denied',true,false)",
        [companyId],
      ),
    );
    await db.exec("RESET ROLE");
  } finally {
    await db.close();
  }
});
