import test from "node:test";
import assert from "node:assert/strict";
import {
  authenticatedTransaction,
  type BoundClient,
} from "../../src/server/auth/transaction";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
/** Pool-boundary contract test, NOT a substitute for independent PostgreSQL backends. */
test("concurrent callers sharing a size-one pool cannot reuse transaction identity or stale role evidence", async () => {
  let turn = Promise.resolve(),
    xid = 0,
    context: string[] | null = null,
    checks = 0,
    elevated = false;
  const released: boolean[] = [];
  const acquire = async (): Promise<BoundClient> => {
    const previous = turn;
    let unlock!: () => void;
    turn = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    await previous;
    return {
      query: async (sql, values) => {
        if (sql.startsWith("BEGIN")) {
          assert.equal(context, null);
          xid++;
        }
        if (sql.includes("pg_backend_pid()"))
          return { rows: [{ pid: 1, xid: String(xid) }] };
        if (sql.includes("set_config")) {
          assert.match(sql, /,true\)/);
          context = JSON.parse(values?.[0] as string);
          assert.equal(context?.[8], String(xid));
        }
        if (sql.includes("unitrally_security.authorize"))
          return { rows: [{ allowed: context?.[4] === values?.[0] }] };
        if (sql === "SELECT synthetic_identity")
          return { rows: [{ subject: context?.[2] }] };
        if (sql === "COMMIT" || sql === "ROLLBACK") context = null;
        return { rows: [] };
      },
      release: (destroy) => {
        released.push(Boolean(destroy));
        unlock();
      },
    };
  };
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
          expiresAt: new Date(Date.now() + 60000),
        },
      }),
      new Headers(),
    );
  const first = await principal("first"),
    second = await principal("second");
  const input = {
    acquire,
    verify: async () => {
      checks++;
      if (elevated) throw new Error("role drift");
    },
    companyId: "10000000-0000-4000-8000-000000000001",
    permission: "property.read" as const,
    context: {
      keyId: "synthetic",
      key: Buffer.alloc(32, 9),
      lifetimeSeconds: 30,
      database: "synthetic",
    },
  };
  const result = await Promise.all(
    [first, second].map((principal) =>
      authenticatedTransaction({ ...input, principal }, async (client) => {
        await new Promise<void>((resolve) => setTimeout(resolve, 5));
        return (await client.query("SELECT synthetic_identity")).rows[0]
          ?.subject;
      }),
    ),
  );
  assert.deepEqual(result, ["first", "second"]);
  assert.equal(context, null);
  elevated = true;
  await assert.rejects(
    authenticatedTransaction({ ...input, principal: first }, async () => {
      throw new Error("must not execute");
    }),
  );
  assert.equal(checks, 3);
  assert.deepEqual(released, [false, false, true]);
});
