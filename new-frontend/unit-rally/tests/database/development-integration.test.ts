import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import {
  installNativeFixture,
  fixtureId as id,
} from "../support/native-security-fixture";
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import { createSyntheticEmailSink } from "../../src/server/development/email-sink";
import { createAuth } from "../../src/server/auth/auth-factory";
import { invitationCapability } from "../../src/server/auth/invitations";
import {
  challengeDigest,
  consumeDatabaseOwnership,
  enrollInvitedIdentity,
} from "../../src/server/auth/enrollment";
import {
  prepareCompany,
  activateCompany,
} from "../../src/server/auth/company-operations";
import { acceptInvitedMembership } from "../../src/server/auth/accept-membership";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { roleProposals } from "../../src/server/auth/role-proposals";
import { createPreparedOperations } from "../../src/server/activation/operations";
import { createEncryptedInvitationOutbox } from "../../src/server/staff/invitation-outbox";
import { createInvitationWorker } from "../../src/server/staff/delivery-worker";
import type { SecurityConnection } from "../../src/server/auth/company-operations";
import type { SessionReader } from "../../src/server/auth/session-contract";

test("composed synthetic development: verified SDK enrollment/login -> provisioning -> persisted hierarchy -> restricted mail/staff/dashboard -> revocation", async () => {
  compilePhase1Activation(); // Frozen package validation, no socket/environment access.
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  const origin = "https://unitrally.example.invalid";
  const inbox = createSyntheticEmailSink({
    purpose: "isolated-synthetic-development",
    origin,
  });
  try {
    const key = await installNativeFixture({
      query: async (s, v) => ({
        rows: (await db.query<Record<string, unknown>>(s, v)).rows,
      }),
      exec: (s) =>
        db.exec(
          s.replaceAll(
            "ON DATABASE unitrally_native_test TO",
            "ON DATABASE postgres TO",
          ),
        ),
    });
    await db.exec("SET ROLE neondb_owner");
    await db.exec(
      readFileSync(
        new URL(
          "../../docs/02-management/security/phase1-worker-candidate.sql",
          import.meta.url,
        ),
        "utf8",
      )
        .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
        .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
    );
    await db.exec("RESET ROLE");
    // Temporary explicit SYNTHETIC recipes; no founder or real-user approval inferred.
    await db.query(
      "INSERT INTO unitrally_onboarding.recipes(id,approval_ref,permissions,valid_until) VALUES($1,'SYNTHETIC-DEVELOPMENT-ONLY',$2,now()+interval '1 hour')",
      [
        id(301),
        [
          ...roleProposals.companyAdministrator.permissions,
          ...roleProposals.buildingSetupOperator.permissions,
        ],
      ],
    );
    await db.query(
      "INSERT INTO unitrally_onboarding.operators(subject,recipe_id,approval_ref,can_recover,valid_until) VALUES('admin',$1,'SYNTHETIC-DEVELOPMENT-ONLY',false,now()+interval '1 hour')",
      [id(301)],
    );
    type Role =
      "unitrally_runtime" | "unitrally_auth_runtime" | "unitrally_mail_runtime";
    let tail = Promise.resolve();
    async function checkout(role: Role | null) {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((r) => {
        release = r;
      });
      await previous;
      await db.exec(role ? `SET ROLE ${role}` : "RESET ROLE");
      return {
        query: async (s: string, v?: unknown[]) => ({
          rows: (await db.query<Record<string, unknown>>(s, v)).rows,
        }),
        release,
      };
    }
    async function withRole<T>(role: Role | null, work: () => Promise<T>) {
      const c = await checkout(role);
      try {
        return await work();
      } finally {
        c.release();
      }
    }
    const connection: SecurityConnection = {
      context: {
        keyId: "test",
        key,
        lifetimeSeconds: 30,
        database: "postgres",
      },
      acquire: () => checkout("unitrally_runtime"),
      verify: async (c) => {
        assert.equal(
          (await c.query("SELECT current_user r")).rows[0]?.r,
          "unitrally_runtime",
        );
      },
    };
    const settings = {
      secret: "synthetic-development-secret-only-".repeat(3),
      origin,
      deliverEmail: inbox.deliver,
      sessionExpiresIn: 3600,
      sessionUpdateAge: 300,
    };
    const auth = createAuth(drizzle(db), settings);
    const readSession: SessionReader = (input) =>
      withRole("unitrally_auth_runtime", () => auth.api.getSession(input));
    const operator = await resolvePrincipal(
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
    const cap = invitationCapability();
    const intent = {
      companyId: id(300),
      requestId: id(302),
      email: "integration.admin@example.invalid",
      name: "Synthetic development company",
      recipeId: id(301),
      capabilityDigest: cap.digest,
      expiresAt: new Date(Date.now() + 1800000),
      kind: "create" as const,
      reasonRef: "SYNTHETIC-DEVELOPMENT-ONLY",
    };
    assert.equal(await prepareCompany(connection, operator, intent), id(302));
    assert.equal(await prepareCompany(connection, operator, intent), id(302));
    const password = "synthetic integration long password";
    async function enroll(token: string, email: string) {
      const challenge = invitationCapability();
      await withRole("unitrally_auth_runtime", () =>
        db.query("SELECT * FROM unitrally_security.begin_ownership($1,$2)", [
          token,
          challengeDigest(challenge.token),
        ]),
      );
      const link = new URL("/activate", origin);
      link.hash = new URLSearchParams({
        capability: token,
        challenge: challenge.token,
      }).toString();
      await inbox.deliver({
        kind: "verification",
        recipient: email,
        url: link.toString(),
      });
      const message = inbox.take(email, "verification");
      assert.ok(message);
      const delivered = new URLSearchParams(new URL(message.url).hash.slice(1));
      return withRole("unitrally_auth_runtime", () =>
        drizzle(db).transaction(async (tx) => {
          const proof = await consumeDatabaseOwnership(
            async (t, d) =>
              (
                await tx.execute(
                  sql`SELECT * FROM unitrally_security.consume_ownership(${t}::text,${d}::text)`,
                )
              ).rows,
            delivered.get("capability")!,
            delivered.get("challenge")!,
          );
          return enrollInvitedIdentity(
            createAuth(tx, settings),
            proof,
            "Synthetic invited identity",
            password,
          );
        }),
      );
    }
    async function login(email: string) {
      const response = await withRole("unitrally_auth_runtime", () =>
        auth.handler(
          new Request(origin + "/api/auth/sign-in/email", {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ email, password }),
          }),
        ),
      );
      assert.equal(response.status, 200);
      const cookie = response.headers.get("set-cookie")?.split(";")[0];
      assert.ok(cookie);
      return new Headers({ cookie });
    }
    await enroll(cap.token, intent.email);
    const adminHeaders = await login(intent.email);
    const admin = await resolvePrincipal(readSession, adminHeaders);
    assert.equal(
      (await activateCompany(connection, admin, id(300), cap.token)).companyId,
      id(300),
    );
    assert.equal(
      (await activateCompany(connection, admin, id(300), cap.token)).companyId,
      id(300),
    );
    const outboxKey = Buffer.alloc(32, 73);
    const compose = () =>
      createPreparedOperations({
        readSession,
        connection,
        outboxForCompany: (c) =>
          createEncryptedInvitationOutbox({
            companyId: c,
            keyId: "synthetic",
            key: outboxKey,
          }),
      });
    const app = compose();
    const create = (
      kind: string,
      n: number,
      property: number,
      name: string,
      fields = {},
    ) => ({
      companyId: id(300),
      propertyId: id(property),
      id: id(n),
      kind,
      operation: "create",
      expectedVersion: 0,
      fields: { name, ...fields },
    });
    await app.mutateBuilding(
      adminHeaders,
      create("building", 320, 320, "Synthetic Karachi"),
    );
    await app.mutateBuilding(adminHeaders, create("floor", 321, 320, "Ground"));
    await app.mutateBuilding(
      adminHeaders,
      create("unit", 322, 320, "A-01", { floorId: id(321) }),
    );
    await app.mutateBuilding(
      adminHeaders,
      create("building", 330, 330, "Synthetic Lahore"),
    );
    await app.mutateBuilding(adminHeaders, create("floor", 331, 330, "Ground"));
    await app.mutateBuilding(
      adminHeaders,
      create("unit", 332, 330, "A-01", { floorId: id(331) }),
    );
    assert.equal(
      (
        await compose().listBuildings(adminHeaders, {
          companyId: id(300),
          kind: "unit",
          propertyId: id(320),
        })
      ).items[0]?.id,
      id(322),
    );
    const duplicates = await Promise.allSettled([
      app.mutateBuilding(
        adminHeaders,
        create("unit", 323, 320, "Race-1", { floorId: id(321) }),
      ),
      app.mutateBuilding(
        adminHeaders,
        create("unit", 324, 320, "\u00a0race-1\t", { floorId: id(321) }),
      ),
    ]);
    assert.equal(duplicates.filter((r) => r.status === "fulfilled").length, 1); // Single-backend queue, not native race evidence.
    assert.equal(
      (
        await app.listBuildings(adminHeaders, {
          companyId: id(1),
          kind: "building",
        })
      ).total,
      0,
    );
    await withRole(null, async () => {
      await db.query(
        "INSERT INTO public.roles(id,company_id,name) VALUES($1,$2,'Synthetic scoped manager')",
        [id(310), id(300)],
      );
      for (const p of roleProposals.propertyManager.permissions)
        await db.query("INSERT INTO public.role_permissions VALUES($1,$2,$3)", [
          id(300),
          id(310),
          p,
        ]);
    });
    await app.mutateStaff(adminHeaders, {
      companyId: id(300),
      operation: "invite",
      requestId: id(340),
      propertyId: id(320),
      roleId: id(310),
      recipient: "integration.manager@example.invalid",
      validFrom: new Date().toISOString(),
      validTo: new Date(Date.now() + 3600000).toISOString(),
      expiresAt: new Date(Date.now() + 1800000).toISOString(),
    });
    const worker = createInvitationWorker({
      acquire: () => checkout("unitrally_mail_runtime"),
      verify: async (c) => {
        assert.equal(
          (await c.query("SELECT current_user r")).rows[0]?.r,
          "unitrally_mail_runtime",
        );
      },
      delivery: {
        origin,
        key: async (name) =>
          name === "synthetic" ? Buffer.from(outboxKey) : null,
        send: inbox.deliver,
      },
    });
    assert.equal((await worker.runOne()).status, "SENT"); // Local capture only, no external delivery.
    const invitation = inbox.take(
      "integration.manager@example.invalid",
      "invitation",
    );
    assert.ok(invitation);
    const staffToken = new URLSearchParams(
      new URL(invitation.url).hash.slice(1),
    ).get("capability")!;
    await enroll(staffToken, "integration.manager@example.invalid");
    const managerHeaders = await login("integration.manager@example.invalid");
    const manager = await resolvePrincipal(readSession, managerHeaders);
    const accepted = await acceptInvitedMembership({
      ...connection,
      principal: manager,
      companyId: id(300),
      token: staffToken,
    });
    await assert.rejects(
      acceptInvitedMembership({
        ...connection,
        principal: manager,
        companyId: id(300),
        token: staffToken,
      }),
    );
    assert.equal(
      (
        await app.listBuildings(managerHeaders, {
          companyId: id(300),
          kind: "building",
        })
      ).total,
      1,
    );
    await assert.rejects(
      app.mutateBuilding(
        managerHeaders,
        create("unit", 333, 330, "Forbidden", { floorId: id(331) }),
      ),
    );
    const overview = await app.dashboard(managerHeaders, {
      companyId: id(300),
      view: "property",
    });
    assert.equal(overview.activeBuildings, 1);
    assert.equal(overview.activeUnits, 2);
    const executive = await app.dashboard(adminHeaders, {
      companyId: id(300),
      view: "executive",
    });
    assert.equal(executive.activeBuildings, 2);
    assert.equal(executive.activeUnits, 3);
    const directory = await app.listStaff(adminHeaders, {
      companyId: id(300),
      mode: "company",
    });
    const member = directory.members.find(
      (m) => m.id === accepted.membershipId,
    );
    assert.ok(member);
    await app.mutateStaff(adminHeaders, {
      companyId: id(300),
      operation: "suspend",
      requestId: id(350),
      membershipId: member.id,
      expectedVersion: member.version,
      reason: "Synthetic immediate revocation rehearsal",
    });
    assert.equal(
      (
        await compose().listBuildings(managerHeaders, {
          companyId: id(300),
          kind: "building",
        })
      ).total,
      0,
    );
    const before = await withRole(
      null,
      async () =>
        (
          await db.query<{ n: number }>(
            "SELECT count(*)::int n FROM public.audit_events WHERE company_id=$1",
            [id(300)],
          )
        ).rows[0]!.n,
    );
    await withRole(null, () =>
      db.exec(
        "CREATE FUNCTION public.synthetic_integration_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic'; END $$; CREATE TRIGGER synthetic_integration_audit_failure BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.synthetic_integration_audit_failure()",
      ),
    );
    await assert.rejects(
      app.mutateBuilding(
        adminHeaders,
        create("unit", 360, 320, "No audit no write", { floorId: id(321) }),
      ),
    );
    assert.equal(
      (
        await compose().listBuildings(adminHeaders, {
          companyId: id(300),
          kind: "unit",
          propertyId: id(320),
        })
      ).total,
      2,
    );
    assert.equal(
      await withRole(
        null,
        async () =>
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::int n FROM public.audit_events WHERE company_id=$1",
              [id(300)],
            )
          ).rows[0]!.n,
      ),
      before,
    );
    assert.ok(before >= 10);
  } finally {
    inbox.clear();
    await db.close();
  }
});

test("synthetic email sink rejects external recipients/origins, expires messages and fails closed in production", async () => {
  let now = 0;
  const sink = createSyntheticEmailSink({
    purpose: "isolated-synthetic-development",
    origin: "https://unitrally.example.invalid",
    now: () => now,
  });
  const message = {
    kind: "verification" as const,
    recipient: "synthetic@example.invalid",
    url: "https://unitrally.example.invalid/activate#synthetic",
  };
  await assert.rejects(
    sink.deliver({ ...message, recipient: "employee@example.com" }),
  );
  await assert.rejects(
    sink.deliver({
      ...message,
      url: "https://elsewhere.example.invalid/activate",
    }),
  );
  await assert.rejects(
    sink.deliver({ ...message, url: "malformed-private-capability" }),
    (error) =>
      error instanceof Error &&
      !JSON.stringify(error).includes("malformed-private-capability"),
  );
  await sink.deliver(message);
  now = 15 * 60 * 1000;
  assert.equal(sink.take(message.recipient, message.kind), null);
  await sink.deliver(message);
  assert.deepEqual(sink.take(message.recipient, message.kind), message);
  assert.equal(sink.take(message.recipient, message.kind), null);
  const env = process.env as Record<string, string | undefined>,
    previous = env.NODE_ENV;
  try {
    env.NODE_ENV = "production";
    assert.throws(() =>
      createSyntheticEmailSink({
        purpose: "isolated-synthetic-development",
        origin: "https://unitrally.example.invalid",
      }),
    );
    await assert.rejects(sink.deliver(message));
    assert.throws(() => sink.take(message.recipient, message.kind));
  } finally {
    if (previous === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = previous;
  }
});
