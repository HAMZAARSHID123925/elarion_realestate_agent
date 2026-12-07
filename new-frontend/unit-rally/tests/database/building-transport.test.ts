import test from "node:test";
import assert from "node:assert/strict";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { createPostgresBuildingRepository } from "../../src/server/buildings/postgres-repository";
import { createBuildingService } from "../../src/server/buildings/service";
import {
  querySchema,
  operationPermission,
} from "../../src/lib/buildings/contracts";
const companyId = "40000000-0000-4000-8000-000000000001";
test("building transport re-verifies every checkout, binds one transaction, discards ambiguous commits and never retries", async () => {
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
  const queries: string[] = [],
    released: boolean[] = [];
  let verifies = 0,
    commitFails = false,
    missingBinding = false;
  const connection = {
    context: {
      keyId: "test",
      key: Buffer.alloc(32, 2),
      database: "synthetic",
      lifetimeSeconds: 30,
    },
    acquire: async () => ({
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.startsWith("SELECT pg_backend"))
          return { rows: missingBinding ? [] : [{ pid: 5, xid: "101" }] };
        if (sql.startsWith("SELECT unitrally_buildings.list"))
          return {
            rows: [
              {
                result: JSON.stringify({
                  items: [],
                  total: 0,
                  page: 1,
                  pageSize: 20,
                  canCreate: false,
                }),
              },
            ],
          };
        if (sql === "COMMIT" && commitFails)
          throw new Error("Synthetic lost acknowledgement");
        return { rows: [] };
      },
      release: (destroy?: boolean) => {
        released.push(!!destroy);
      },
    }),
    verify: async () => {
      verifies++;
    },
  };
  const repository = createPostgresBuildingRepository(connection, principal);
  const q = querySchema.parse({ companyId, kind: "building" });
  await repository.list(q);
  await repository.list(q);
  assert.equal(verifies, 2);
  assert.deepEqual(released, [false, false]);
  assert.equal(queries.filter((s) => s === "COMMIT").length, 2);
  assert.equal(
    queries.filter((s) => s.includes("set_config('unitrally.context'")).length,
    2,
  );
  commitFails = true;
  await assert.rejects(repository.list(q), /Reconcile|reconcile/);
  assert.equal(queries.filter((s) => s === "COMMIT").length, 3);
  assert.equal(released.at(-1), true);
  missingBinding = true;
  await assert.rejects(repository.list(q));
  assert.equal(
    queries.filter((s) => s.startsWith("SELECT unitrally_buildings.list"))
      .length,
    3,
  );
  assert.equal(verifies, 4);
});
test("service rejects repository scope substitution and canonical lifecycle keys remain explicit", async () => {
  const service = createBuildingService({
    list: async () => ({
      items: [],
      total: 0,
      page: 2,
      pageSize: 20,
      canCreate: false,
    }),
    mutate: async () => {
      throw new Error("unused");
    },
  });
  await assert.rejects(
    service.list({ companyId, kind: "building" }),
    /evidence/,
  );
  assert.equal(operationPermission("block", "create"), "property.update");
  assert.equal(operationPermission("floor", "archive"), "property.archive");
  assert.equal(operationPermission("floor", "restore"), "property.restore");
  assert.equal(operationPermission("unit", "update"), "unit.update");
});
