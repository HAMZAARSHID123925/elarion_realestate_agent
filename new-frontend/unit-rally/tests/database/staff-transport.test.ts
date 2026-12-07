import test from "node:test";
import assert from "node:assert/strict";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { createStaffPostgresRepository } from "../../src/server/staff/postgres-repository";
import { staffQuery, staffCommand } from "../../src/lib/staff/contracts";
import { createEncryptedInvitationOutbox } from "../../src/server/staff/invitation-outbox";
const companyId = "70000000-0000-4000-8000-000000000001",
  requestId = "70000000-0000-4000-8000-000000000002";
test("staff transport validates each checkout, denies unconfigured invitation staging before SQL and never retries uncertain commits", async () => {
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
  let verifies = 0,
    acquired = 0,
    commitFails = false,
    missingBinding = false;
  const calls: string[] = [],
    releases: boolean[] = [];
  const connection = {
    context: {
      keyId: "test",
      key: Buffer.alloc(32, 7),
      database: "synthetic",
      lifetimeSeconds: 30,
    },
    acquire: async () => {
      acquired++;
      return {
        query: async (sql: string) => {
          calls.push(sql);
          if (sql.startsWith("SELECT pg_backend"))
            return { rows: missingBinding ? [] : [{ pid: 10, xid: "100" }] };
          if (sql.includes("staff.snapshot"))
            return {
              rows: [
                {
                  result: JSON.stringify({
                    companyId,
                    mode: "company",
                    propertyId: null,
                    members: [],
                    total: 0,
                    page: 1,
                    pageSize: 20,
                    invitations: [],
                    roles: [],
                    properties: [],
                    capabilities: {
                      directory: true,
                      invite: false,
                      assign: false,
                      manage: false,
                    },
                    auditAvailable: false,
                  }),
                },
              ],
            };
          if (sql === "COMMIT" && commitFails)
            throw new Error("Synthetic lost acknowledgement");
          return { rows: [] };
        },
        release: (destroy?: boolean) => {
          releases.push(!!destroy);
        },
      };
    },
    verify: async () => {
      verifies++;
    },
  };
  const repository = createStaffPostgresRepository(connection, principal);
  await assert.rejects(
    repository.mutate(
      staffCommand.parse({
        companyId,
        requestId,
        operation: "invite",
        recipient: "synthetic.recipient@example.invalid",
        roleId: requestId,
        validFrom: new Date().toISOString(),
        validTo: null,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }),
    ),
    /delivery is not activated/,
  );
  assert.equal(acquired, 0);
  const q = staffQuery.parse({ companyId, mode: "company" });
  await repository.list(q);
  await repository.list(q);
  assert.equal(verifies, 2);
  assert.deepEqual(releases, [false, false]);
  commitFails = true;
  await assert.rejects(repository.list(q), /Reconcile|reconcile/);
  assert.equal(calls.filter((s) => s === "COMMIT").length, 3);
  assert.equal(releases.at(-1), true);
  missingBinding = true;
  await assert.rejects(repository.list(q));
  assert.equal(calls.filter((s) => s.includes("staff.snapshot")).length, 3);
});
test("outbox validates key material and only sends encrypted bytes to its bound transaction", async () => {
  assert.throws(() =>
    createEncryptedInvitationOutbox({
      companyId,
      keyId: "invalid key",
      key: Buffer.alloc(32),
    }),
  );
  let values: unknown[] = [];
  const capability = "A".repeat(43),
    outbox = createEncryptedInvitationOutbox({
      companyId,
      keyId: "synthetic-v1",
      key: Buffer.alloc(32, 17),
    });
  await outbox.stage(
    {
      query: async (sql, args) => {
        assert.match(sql, /stage_delivery/);
        values = args ?? [];
        return { rows: [{ staged: true }] };
      },
      release: () => {},
    },
    { requestId, capability },
  );
  assert.equal(values[0], companyId);
  assert.equal(values[1], requestId);
  assert.equal((values[3] as Buffer).length, 12);
  assert.equal((values[5] as Buffer).length, 16);
  assert.equal((values[4] as Buffer).includes(Buffer.from(capability)), false);
  assert.equal(
    values.some((v) => v === capability),
    false,
  );
});
