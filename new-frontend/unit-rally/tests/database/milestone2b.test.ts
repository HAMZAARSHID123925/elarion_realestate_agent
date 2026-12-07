import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import {
  createAuth,
  type SecurityEmail,
} from "../../src/server/auth/auth-factory";
import {
  enrollInvitedIdentity,
  verifyEnrollmentOwnership,
} from "../../src/server/auth/enrollment";
import { invitationCapability } from "../../src/server/auth/invitations";
import {
  roleProposals,
  proposedDelegation,
} from "../../src/server/auth/role-proposals";
import { permitsDelegation } from "../../src/server/auth/permission-contract";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { activationPlan } from "../../scripts/check-security-activation";
import { readContextConfiguration } from "../../src/server/auth/context-configuration";
import { requirePermission } from "../../src/server/auth/guards";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { provisionCompany } from "../../src/server/auth/provisioning";
import type { AuthoritySnapshot } from "../../src/server/auth/authorization";
import { resetRequestResponse } from "../../src/server/auth/http";

test("invited email/password enrollment, login, verified ownership, reset/replay and session revocation use the real SDK offline", async () => {
  const db = new PGlite();
  try {
    await db.exec(loadPackage().migrations[0]!.sql);
    const messages: SecurityEmail[] = [];
    const config = {
      secret: "synthetic-offline-security-secret-".repeat(3),
      origin: "https://unitrally.example.invalid",
      deliverEmail: async (m: SecurityEmail) => {
        messages.push(m);
      },
    };
    const auth = createAuth(drizzle(db), config);
    const challenge = invitationCapability(),
      invite = invitationCapability();
    let consumed = false;
    const proof = await verifyEnrollmentOwnership(
      async (work) =>
        work({
          lockChallenge: async () => ({
            inviteId: "synthetic-invite",
            email: "Invited@Example.Invalid",
            expiresAt: Date.now() + 60000,
            consumed,
            revoked: false,
          }),
          reauthorize: async () => true,
          consumeChallenge: async () => {
            consumed = true;
          },
        }),
      invite.token,
      challenge.token,
    );
    const password = "synthetic invited long password";
    const identity = await drizzle(db).transaction(async (tx) =>
      enrollInvitedIdentity(
        createAuth(tx, config),
        proof,
        "Synthetic invited user",
        password,
      ),
    );
    assert.ok(identity.subject);
    await assert.rejects(
      enrollInvitedIdentity(auth, proof, "Replay", password),
    );
    await assert.rejects(
      enrollInvitedIdentity(
        auth,
        {
          inviteId: "fake",
          email: "fake@example.invalid",
          expiresAt: Date.now() + 60000,
        } as never,
        "Forged",
        password,
      ),
    );
    const request = async (
      path: string,
      body: unknown,
      cookie?: string,
      origin = config.origin,
    ) =>
      auth.handler(
        new Request(config.origin + "/api/auth/" + path, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin,
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(body),
        }),
      );
    assert.equal(
      (
        await request("sign-up/email", {
          email: "public@example.invalid",
          password,
          name: "Public",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request("sign-in/email", {
          email: "invited@example.invalid",
          password: "wrong password long enough",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request(
          "sign-in/email",
          { email: "invited@example.invalid", password },
          undefined,
          "https://evil.example.invalid",
        )
      ).status,
      403,
    );
    const signedIn = await request("sign-in/email", {
      email: "invited@example.invalid",
      password,
      rememberMe: false,
    });
    assert.equal(signedIn.status, 200);
    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    assert.ok(
      await auth.api.getSession({
        headers: new Headers({ cookie }),
        query: { disableCookieCache: true, disableRefresh: true },
      }),
    );
    await request("request-password-reset", {
      email: "absent@example.invalid",
    });
    assert.equal(messages.length, 0);
    const requested = await request("request-password-reset", {
      email: "invited@example.invalid",
    });
    assert.equal(requested.status, 200);
    assert.equal(messages.length, 1);
    const token = new URL(messages[0]!.url).searchParams.get("token");
    assert.ok(token);
    const newPassword = "synthetic changed long password";
    const reset = await request("reset-password", { token, newPassword });
    assert.equal(reset.status, 200);
    assert.equal(
      await auth.api.getSession({
        headers: new Headers({ cookie }),
        query: { disableCookieCache: true, disableRefresh: true },
      }),
      null,
    );
    assert.notEqual(
      (await request("reset-password", { token, newPassword })).status,
      200,
    );
    await assert.rejects(
      auth.api.signInEmail({
        body: { email: "invited@example.invalid", password },
      }),
    );
    assert.ok(
      await auth.api.signInEmail({
        body: { email: "invited@example.invalid", password: newPassword },
      }),
    );
    await db.query(
      'UPDATE unitrally_auth."user" SET email_verified=false WHERE id=$1',
      [identity.subject],
    );
    await assert.rejects(
      auth.api.signInEmail({
        body: { email: "invited@example.invalid", password: newPassword },
      }),
    );
    assert.equal(
      (await db.query('SELECT * FROM unitrally_auth."user"')).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});

test("role proposals remain unapproved and manager delegation never grants admin, self, or wider permissions", () => {
  assert.equal(
    resetRequestResponse(new Response(null, { status: 500 })).status,
    202,
  );
  assert.equal(
    resetRequestResponse(new Response(null, { status: 200 })).status,
    202,
  );
  assert.equal(
    resetRequestResponse(new Response(null, { status: 403 })).status,
    403,
  );
  assert.equal(activationPlan().executionSupported, false);
  assert.throws(() => readContextConfiguration({}));
  assert.throws(() =>
    readContextConfiguration({
      UNITRALLY_CONTEXT_KEY_ID: "test",
      UNITRALLY_CONTEXT_KEY: "not-a-key",
    }),
  );
  assert.equal(proposedDelegation.status, "PROPOSED_NOT_APPROVED");
  assert.ok(
    !roleProposals.companyAdministrator.permissions.includes(
      "audit.read" as never,
    ),
  );
  const evidence = {
    actor: "manager",
    target: "reader",
    company: "A",
    targetCompany: "A",
    property: "A1",
    delegatedProperty: "A1",
    scope: "property" as const,
    active: true,
    hasDelegationPermission: true,
    targetSuspended: false,
    role: "reader",
    allowedRoles: ["reader"],
    currentRolePermissions: [...roleProposals.propertyReader.permissions],
    ownPermissions: [...roleProposals.propertyManager.permissions],
    ceiling: [...proposedDelegation.ceiling],
  };
  assert.equal(permitsDelegation(evidence), true);
  for (const patch of [
    { target: "manager" },
    { scope: "company" as const },
    { property: "A2" },
    { targetCompany: "B" },
    { ceiling: [] },
    { currentRolePermissions: ["company.roles.manage"] },
  ])
    assert.equal(permitsDelegation({ ...evidence, ...patch }), false);
  const candidate = readFileSync(
    new URL(
      "../../docs/02-management/security/milestone2-security-candidate.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(candidate, /OFFLINE CANDIDATE/);
});

test("server guards reload membership every request and never infer provisioning authority from a company role", async () => {
  const principal = await resolvePrincipal(
    async () => ({
      user: { id: "u", email: "u@example.invalid", emailVerified: true },
      session: {
        id: "s",
        userId: "u",
        expiresAt: new Date(Date.now() + 60000),
      },
    }),
    new Headers(),
  );
  const state: AuthoritySnapshot = {
    subject: "u",
    companyId: "A",
    profileActive: true,
    companyActive: true,
    membership: {
      id: "m",
      suspended: false,
      from: 0,
      to: null,
      revoked: false,
    },
    grants: [
      {
        companyId: "A",
        scope: "property",
        propertyId: "A1",
        from: 0,
        to: null,
        revoked: false,
        permissions: ["property.read"],
      },
    ],
  };
  let reads = 0;
  const repo = {
    load: async () => {
      reads++;
      return state;
    },
  };
  await requirePermission(repo, principal, {
    companyId: "A",
    propertyId: "A1",
    permission: "property.read",
  });
  state.membership.revoked = true;
  await assert.rejects(
    requirePermission(repo, principal, {
      companyId: "A",
      propertyId: "A1",
      permission: "property.read",
    }),
  );
  assert.equal(reads, 2);
  await assert.rejects(
    provisionCompany(
      async (work) =>
        work({
          lockOperator: async () => null,
          lockRequest: async () => null,
          lockRecipient: async () => null,
          createCompanyAndAdministrator: async () => {
            throw new Error("must not execute");
          },
          appendProvisioningAudit: async () => {
            throw new Error("must not execute");
          },
        }),
      principal,
      principal,
      "request",
    ),
  );
});
