import test from "node:test";
import assert from "node:assert/strict";
import {
  createOnboardingHandler,
  type OnboardingRuntime,
} from "../../src/server/auth/onboarding-http";
import { createDurableRateLimiter } from "../../src/server/auth/rate-limit";
import { invitationCapability } from "../../src/server/auth/invitations";
import { readActivationConfiguration } from "../../src/server/auth/activation-configuration";
import { permitsDelegation } from "../../src/server/auth/permission-contract";
import { publicSessionResponse } from "../../src/server/auth/http";

test("onboarding HTTP: inactive gate, exact origin, size, schema, rate and verified-session boundaries", async () => {
  const origin = "https://unitrally.example.invalid",
    cap = invitationCapability().token;
  let calls = 0,
    approved = false;
  const runtime: OnboardingRuntime = {
    access: async () => {
      throw new Error("Not used by this test");
    },
    origin,
    allow: async () => true,
    readSession: async () =>
      approved
        ? {
            user: {
              id: "recipient",
              email: "recipient@example.invalid",
              emailVerified: true,
            },
            session: {
              id: "session",
              userId: "recipient",
              expiresAt: new Date(Date.now() + 60000),
            },
          }
        : null,
    request: async () => {
      calls++;
      throw new Error("PRIVATE provider details");
    },
    enroll: async () => {
      calls++;
    },
    accept: async (principal) => {
      assert.equal(principal.subject, "recipient");
      calls++;
    },
  };
  const handler = createOnboardingHandler(runtime);
  const req = (body: unknown, from = origin) =>
    new Request(origin + "/api/onboarding/accept", {
      method: "POST",
      headers: { origin: from, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const acceptance = {
    capability: cap,
    companyId: "10000000-0000-4000-8000-000000000001",
    kind: "invitation",
  };
  assert.equal(
    (await createOnboardingHandler(null)(req(acceptance), "accept")).status,
    503,
  );
  assert.equal((await handler(req(acceptance), "prepare-company")).status, 404);
  assert.equal(
    (
      await handler(
        req(acceptance, "https://attacker.example.invalid"),
        "accept",
      )
    ).status,
    403,
  );
  assert.equal(
    (await handler(req({ ...acceptance, actor: "forged" }), "accept")).status,
    400,
  );
  assert.equal(
    (await handler(req({ payload: "x".repeat(9000) }), "accept")).status,
    400,
  );
  assert.equal((await handler(req(acceptance), "accept")).status, 401);
  assert.equal(calls, 0);
  approved = true;
  assert.equal((await handler(req(acceptance), "accept")).status, 200);
  const generic = await handler(req({ capability: cap }), "request");
  assert.equal(generic.status, 202);
  assert.doesNotMatch(await generic.text(), /PRIVATE|provider/);
  assert.equal(generic.headers.get("cache-control"), "no-store");
  assert.equal(
    (
      await handler(
        req({
          capability: cap,
          challenge: cap,
          name: "Synthetic",
          password: "long synthetic password",
        }),
        "enroll",
      )
    ).status,
    200,
  );
  const limited = createOnboardingHandler({
    ...runtime,
    allow: async () => false,
  });
  assert.equal((await limited(req(acceptance), "accept")).status, 429);
  const failed = createOnboardingHandler({
    ...runtime,
    allow: async () => {
      throw new Error("private");
    },
  });
  assert.equal((await failed(req(acceptance), "accept")).status, 503);
});

test("durable limiter hashes trusted address, refuses spoofed headers/missing evidence and fails closed", async () => {
  let seen = "",
    calls = 0;
  const limiter = createDurableRateLimiter({
    key: Buffer.alloc(32, 7),
    clientAddress: async () => null,
    take: async () => {
      calls++;
      return true;
    },
  });
  const req = new Request("https://unitrally.example.invalid", {
    headers: { "x-forwarded-for": "1.2.3.4" },
  });
  assert.equal(await limiter(req, "request"), false);
  assert.equal(calls, 0);
  const trusted = createDurableRateLimiter({
    key: Buffer.alloc(32, 7),
    clientAddress: async () => "synthetic-approved-proxy-address",
    take: async (bucket) => {
      seen = bucket;
      return false;
    },
  });
  assert.equal(await trusted(req, "request"), false);
  assert.match(seen, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(seen, /synthetic/);
  const outage = createDurableRateLimiter({
    key: Buffer.alloc(32, 7),
    clientAddress: async () => "synthetic",
    take: async () => {
      throw new Error("private");
    },
  });
  assert.equal(await outage(req, "request"), false);
});

test("activation configuration rejects missing settings and elevated credential fallback without printing inputs", () => {
  const synthetic = {
    BETTER_AUTH_SECRET: "synthetic-local-test-only-".repeat(3),
    BETTER_AUTH_URL: "https://unitrally.example.invalid",
    DATABASE_URL:
      "postgresql://unitrally_runtime:synthetic-only@ep-test-pooler.example.neon.tech/neondb?sslmode=verify-full",
    DATABASE_URL_AUTH:
      "postgresql://unitrally_auth_runtime:synthetic-only@ep-test-pooler.example.neon.tech/neondb?sslmode=verify-full",
    UNITRALLY_CONTEXT_KEY_ID: "synthetic",
    UNITRALLY_CONTEXT_KEY: "11".repeat(32),
    SECURITY_RATE_LIMIT_KEY: "22".repeat(32),
  };
  assert.equal(
    readActivationConfiguration(synthetic).origin,
    synthetic.BETTER_AUTH_URL,
  );
  for (const key of Object.keys(synthetic)) {
    assert.throws(
      () => readActivationConfiguration({ ...synthetic, [key]: "" }),
      (error) =>
        error instanceof Error &&
        !error.message.includes("postgresql") &&
        !error.message.includes("synthetic-only"),
    );
  }
  assert.throws(() =>
    readActivationConfiguration({
      ...synthetic,
      DATABASE_URL_AUTH: synthetic.DATABASE_URL_AUTH.replace(
        "unitrally_auth_runtime",
        "neondb_owner",
      ),
    }),
  );
});

test("pending audit visibility can never be delegated even when an alleged ceiling contains it", () => {
  assert.equal(
    permitsDelegation({
      actor: "a",
      target: "b",
      company: "c",
      targetCompany: "c",
      property: "p",
      delegatedProperty: "p",
      scope: "property",
      active: true,
      hasDelegationPermission: true,
      targetSuspended: false,
      role: "reader",
      allowedRoles: ["reader"],
      currentRolePermissions: ["audit.read"],
      ownPermissions: ["audit.read"],
      ceiling: ["audit.read"],
    }),
    false,
  );
});

test("public session projection never returns SDK bearer tokens, credential fields or network identifiers", async () => {
  const response = await publicSessionResponse(
    Response.json({
      user: {
        id: "synthetic",
        name: "Synthetic",
        email: "synthetic@example.invalid",
        emailVerified: true,
        password: "must-not-leak",
      },
      session: {
        id: "internal",
        token: "must-not-leak",
        ipAddress: "must-not-leak",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      },
    }),
  );
  const body = await response.text();
  assert.doesNotMatch(body, /must-not-leak|password|token|ipAddress|internal/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(
    await (await publicSessionResponse(Response.json(null))).text(),
    "null",
  );
});
