import assert from "node:assert/strict";
import { z } from "zod";
import { createDevelopmentApplication } from "../../src/server/development/application";
import { createDatabaseInfrastructure } from "../../src/lib/db/client";
import { readDevelopmentConfiguration } from "../../src/server/development/configuration";
import { assertDevelopmentDatabaseTarget } from "../../src/server/development/database-target";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { createPostgresBuildingRepository } from "../../src/server/buildings/postgres-repository";
import { createBuildingService } from "../../src/server/buildings/service";
import type { QueryClient } from "./phase1-migration-package";
import { roleProposals } from "../../src/server/auth/role-proposals";
import type { BoundClient } from "../../src/server/auth/transaction";
import { randomUUID } from "node:crypto";

const identity = z
  .object({
    email: z.email().endsWith("@example.invalid"),
    password: z.string().min(16),
  })
  .strict();
export const acceptanceInput = z
  .object({
    admin: identity,
    otherAdmin: identity,
    manager: identity,
    companyId: z.uuid(),
    otherCompanyId: z.uuid(),
    assignedPropertyId: z.uuid(),
    managerRoleId: z.uuid(),
    managerMembershipId: z.uuid(),
  })
  .strict();
export const acceptanceScenarios = [
  "SDK login/logout",
  "persistent hierarchy",
  "normalized uniqueness",
  "scoped staff invitations",
  "revocation",
  "cross-company isolation",
  "stored dashboard counts",
  "atomic audit evidence",
  "independent-backend race",
  "desktop/mobile refresh",
] as const;

/** NO setup/owner writes. Requires separately approved synthetic enrollment,
 * company provisioning and manager assignment through the real workflows first.
 * The audit observer must be a separately verified READ ONLY operator connection.
 * Native pg infrastructure is constructed here: embedded fixture injection is not
 * supported. This function is never imported by an application route or CI. */
export async function runNeonAcceptance(raw: unknown, observer: QueryClient) {
  const input = acceptanceInput.parse(raw),
    config = readDevelopmentConfiguration(process.env);
  if (
    input.companyId === input.otherCompanyId ||
    new Set([input.admin.email, input.otherAdmin.email, input.manager.email])
      .size !== 3
  )
    throw new Error("Separate synthetic subjects/companies required");
  await assertDevelopmentDatabaseTarget(observer);
  const ro = (
    await observer.query(
      "SELECT current_setting('transaction_read_only') AS ro",
    )
  ).rows;
  if (ro.length !== 1 || ro[0]?.ro !== "on")
    throw new Error("Read-only audit observer required");
  const app = createDevelopmentApplication();
  const extra = createDatabaseInfrastructure();
  try {
    async function login(who: z.infer<typeof identity>) {
      const r = await app.auth.handler(
        new Request(config.origin + "/api/auth/sign-in/email", {
          method: "POST",
          headers: {
            origin: config.origin,
            "content-type": "application/json",
          },
          body: JSON.stringify(who),
        }),
      );
      assert.equal(r.status, 200, "Real restricted Better Auth login required");
      const cookie = r.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; ");
      assert.ok(cookie);
      return new Headers({ cookie, origin: config.origin });
    }
    const admin = await login(input.admin),
      other = await login(input.otherAdmin),
      manager = await login(input.manager);
    const ops = app.operations;
    const managerActor = await resolvePrincipal(
      app.auth.api.getSession,
      manager,
    );
    const permissions = (
      await observer.query(
        "SELECT permission_key FROM public.role_permissions WHERE company_id=$1 AND role_id=$2 ORDER BY permission_key",
        [input.companyId, input.managerRoleId],
      )
    ).rows.map((r) => r.permission_key);
    assert.deepEqual(
      permissions,
      [...roleProposals.propertyManager.permissions].sort(),
      "Only exact proposed manager recipe is in acceptance scope",
    );
    const memberProof = (
      await observer.query(
        "SELECT m.id FROM public.company_memberships m JOIN public.profiles p ON p.id=m.user_id WHERE m.company_id=$1 AND m.id=$2 AND p.auth_subject=$3 AND m.suspended_at IS NULL AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp() AND (m.valid_to IS NULL OR m.valid_to>clock_timestamp())",
        [input.companyId, input.managerMembershipId, managerActor.subject],
      )
    ).rows;
    assert.equal(
      memberProof.length,
      1,
      "Verified manager membership binding required",
    );
    const grants = (
      await observer.query(
        "SELECT role_id,scope_type,property_id,valid_to FROM public.membership_roles WHERE company_id=$1 AND membership_id=$2 AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND (valid_to IS NULL OR valid_to>clock_timestamp())",
        [input.companyId, input.managerMembershipId],
      )
    ).rows;
    assert.equal(grants.length, 1);
    assert.equal(grants[0]?.role_id, input.managerRoleId);
    assert.equal(grants[0]?.scope_type, "property");
    assert.equal(grants[0]?.property_id, input.assignedPropertyId);
    assert.ok(
      grants[0]?.valid_to &&
        new Date(grants[0].valid_to as string).getTime() <= config.expiresAt,
      "Manager grant must end within the approved lease",
    );

    const companies = (
      await observer.query(
        "SELECT id FROM public.companies WHERE id=ANY($1::uuid[]) AND name LIKE 'SYNTHETIC DEVELOPMENT%' AND archived_at IS NULL",
        [[input.companyId, input.otherCompanyId]],
      )
    ).rows;
    assert.equal(
      companies.length,
      2,
      "Two explicitly synthetic companies required",
    );
    assert.ok(
      (
        await ops.listBuildings(other, {
          companyId: input.otherCompanyId,
          kind: "building",
        })
      ).total > 0,
      "Other admin must have actual own-company records",
    );
    const bounds = (
      await observer.query(
        'SELECT (SELECT count(*)::int FROM public.companies) companies,(SELECT count(*)::int FROM unitrally_auth."user") users,(SELECT count(*)::int FROM public.properties) buildings,(SELECT count(*)::int FROM public.blocks) blocks,(SELECT count(*)::int FROM public.floors) floors,(SELECT count(*)::int FROM public.units) units,(SELECT count(*)::int FROM public.audit_events) audits,(SELECT count(*)::int FROM unitrally_auth.session) sessions',
      )
    ).rows;
    assert.equal(bounds.length, 1);
    const b = bounds[0]!;
    assert.equal(b.companies, 2);
    assert.equal(b.users, 4);
    for (const [name, max] of Object.entries({
      buildings: 5,
      blocks: 1,
      floors: 7,
      units: 9,
      audits: 88,
      sessions: 20,
    }))
      assert.ok(
        typeof b[name] === "number" && (b[name] as number) <= max,
        "Bounded synthetic capacity required",
      );
    const ids = {
      building: randomUUID(),
      block: randomUUID(),
      floor: randomUUID(),
      unit: randomUUID(),
      raceA: randomUUID(),
      raceB: randomUUID(),
    };
    const create = (kind: string, id: string, name: string, fields = {}) => ({
      companyId: input.companyId,
      propertyId: ids.building,
      id,
      kind,
      operation: "create",
      expectedVersion: 0,
      fields: { name, ...fields },
    });
    const audit = async () => {
      const rows = (
        await observer.query(
          "SELECT count(*)::int n FROM public.audit_events WHERE company_id=$1",
          [input.companyId],
        )
      ).rows;
      if (rows.length !== 1 || typeof rows[0]?.n !== "number")
        throw new Error("Audit evidence unavailable");
      return rows[0].n;
    };
    const before = await audit();
    await ops.mutateBuilding(
      admin,
      create("building", ids.building, "SYNTHETIC DEVELOPMENT F2"),
    );
    await ops.mutateBuilding(
      admin,
      create("block", ids.block, "Synthetic block"),
    );
    await ops.mutateBuilding(
      admin,
      create("floor", ids.floor, "Synthetic floor", { blockId: ids.block }),
    );
    await ops.mutateBuilding(
      admin,
      create("unit", ids.unit, "F2-01", { floorId: ids.floor }),
    );
    const query = {
      companyId: input.companyId,
      propertyId: ids.building,
      kind: "unit",
    };
    assert.equal((await ops.listBuildings(admin, query)).total, 1);
    assert.equal(
      await audit(),
      before + 4,
      "One atomic audit per successful mutation",
    );
    await assert.rejects(
      ops.mutateBuilding(
        admin,
        create("unit", randomUUID(), "\u00a0f2-01\t", { floorId: ids.floor }),
      ),
    );
    assert.equal(
      await audit(),
      before + 4,
      "Rejected duplicate cannot leave audit/business residue",
    );
    assert.equal((await ops.listBuildings(other, query)).total, 0);
    assert.equal((await ops.listBuildings(manager, query)).total, 0);
    assert.ok(
      (
        await ops.listBuildings(manager, {
          companyId: input.companyId,
          kind: "building",
        })
      ).items.some((r) => r.id === input.assignedPropertyId),
    );

    // Hold two real transactions at verify() until BOTH have distinct backend PIDs.
    const base = extra.securityConnection(config.context),
      pids: number[] = [];
    let release!: () => void;
    const barrier = new Promise<void>((r) => {
      release = r;
    });
    const actor = await resolvePrincipal(app.auth.api.getSession, admin);
    const repository = createPostgresBuildingRepository(
      {
        ...base,
        verify: async (c) => {
          await base.verify(c);
          await assertDevelopmentDatabaseTarget(c);
          const rows = (await c.query("SELECT pg_backend_pid() AS pid")).rows;
          if (rows.length !== 1 || typeof rows[0]?.pid !== "number")
            throw new Error("Native backend proof missing");
          pids.push(rows[0].pid);
          if (pids.length === 2) release();
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              barrier,
              new Promise<never>((_, reject) => {
                timer = setTimeout(
                  () =>
                    reject(new Error("Independent backend rendezvous timeout")),
                  10000,
                );
              }),
            ]);
          } finally {
            clearTimeout(timer);
          }
          if (pids.length !== 2 || pids[0] === pids[1])
            throw new Error("Two distinct Neon backends required");
        },
      },
      actor,
    );
    const service = createBuildingService(repository);
    const race = await Promise.allSettled([
      service.mutate(
        create("unit", ids.raceA, "F2-RACE", { floorId: ids.floor }),
      ),
      service.mutate(
        create("unit", ids.raceB, "f2-race", { floorId: ids.floor }),
      ),
    ]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await ops.listBuildings(admin, query)).total, 2);
    assert.equal(await audit(), before + 5);
    const abortId = randomUUID(),
      auditBeforeAbort = await audit();
    const originals = new WeakMap<BoundClient, BoundClient>();
    const abortService = createBuildingService(
      createPostgresBuildingRepository(
        {
          ...base,
          acquire: async () => {
            const raw = await base.acquire();
            const wrapped: BoundClient = {
              query: async (sql, values) => {
                if (sql === "COMMIT")
                  throw new Error("Synthetic precommit cancellation");
                return raw.query(sql, values);
              },
              release: (destroy) => raw.release(destroy),
            };
            originals.set(wrapped, raw);
            return wrapped;
          },
          verify: async (client) => {
            const raw = originals.get(client);
            if (!raw) throw new Error("Unknown native checkout");
            await base.verify(raw);
            await assertDevelopmentDatabaseTarget(raw);
          },
        },
        actor,
      ),
    );
    await assert.rejects(
      abortService.mutate(
        create("unit", abortId, "F2-ABORT", { floorId: ids.floor }),
      ),
    );
    assert.equal((await ops.listBuildings(admin, query)).total, 2);
    assert.equal(
      await audit(),
      auditBeforeAbort,
      "Business and audit must roll back together",
    );
    const executive = await ops.dashboard(admin, {
      companyId: input.companyId,
      view: "executive",
    });
    const buildings = await ops.listBuildings(admin, {
      companyId: input.companyId,
      kind: "building",
    });
    assert.equal(executive.activeBuildings, buildings.total);
    let units = 0;
    assert.ok(buildings.total <= 20, "Bounded synthetic fixture expected");
    for (const p of buildings.items)
      units += (
        await ops.listBuildings(admin, {
          companyId: input.companyId,
          propertyId: p.id,
          kind: "unit",
        })
      ).total;
    assert.equal(executive.activeUnits, units);
    await ops.mutateStaff(admin, {
      companyId: input.companyId,
      operation: "invite",
      requestId: randomUUID(),
      propertyId: input.assignedPropertyId,
      roleId: input.managerRoleId,
      recipient: "f2.pending@example.invalid",
      validFrom: new Date().toISOString(),
      validTo: new Date(
        Math.min(config.expiresAt, Date.now() + 3600000),
      ).toISOString(),
      expiresAt: new Date(
        Math.min(config.expiresAt, Date.now() + 1800000),
      ).toISOString(),
    });
    assert.equal((await app.worker.runOne()).status, "SENT");
    assert.ok(
      app.inbox.take("f2.pending@example.invalid", "invitation"),
      "Restricted worker must deliver only into local memory",
    );
    const directory = await ops.listStaff(admin, {
      companyId: input.companyId,
      mode: "company",
    });
    const member = directory.members.find(
      (m) => m.id === input.managerMembershipId,
    );
    assert.ok(member);
    await ops.mutateStaff(admin, {
      companyId: input.companyId,
      operation: "suspend",
      requestId: randomUUID(),
      membershipId: member.id,
      expectedVersion: member.version,
      reason: "SYNTHETIC F2 revocation acceptance",
    });
    assert.equal(
      (
        await ops.listBuildings(manager, {
          companyId: input.companyId,
          kind: "building",
        })
      ).total,
      0,
    );
    const logout = await app.auth.handler(
      new Request(config.origin + "/api/auth/sign-out", {
        method: "POST",
        headers: admin,
      }),
    );
    assert.equal(logout.status, 200);
    await assert.rejects(resolvePrincipal(app.auth.api.getSession, admin));
    return {
      status: "PASS",
      backend: "NEON_POSTGRESQL",
      distinctBackendPids: pids,
      created: ids,
      browser: "RUN_SEPARATE_BROWSER_SUITE",
    };
  } finally {
    await app.close();
    await extra.close();
  }
}
