import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import {
  permits,
  type AuthoritySnapshot,
} from "../../src/server/auth/authorization";
import { signContext } from "../../src/server/auth/identity-context";
import {
  acceptInvitation,
  invitationCapability,
  type InvitationTransaction,
} from "../../src/server/auth/invitations";
import { permittedAuthEndpoint } from "../../src/server/auth/http";
import { authenticatedTransaction } from "../../src/server/auth/transaction";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { drizzle } from "drizzle-orm/pglite";
import { createAuth } from "../../src/server/auth/auth-factory";
import {
  readAuthConnectionOptions,
  assertAuthRole,
  authDataBoundaryCheck,
} from "../../src/server/auth/environment";
import { deniedCapabilities } from "../../src/lib/db/security";

const company = "11111111-1111-4111-8111-111111111111";
const property = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const profile = "44444444-4444-4444-8444-444444444444";
const member = "55555555-5555-4555-8555-555555555555";
const role = "66666666-6666-4666-8666-666666666666";
const principal = () =>
  resolvePrincipal(async (input) => {
    assert.equal(input.query.disableCookieCache, true);
    return {
      user: {
        id: "synthetic-user",
        email: "sample@example.invalid",
        emailVerified: true,
      },
      session: {
        id: "synthetic-session",
        userId: "synthetic-user",
        expiresAt: new Date(Date.now() + 3600000),
      },
    };
  }, new Headers());

test("fresh session lookup denies absent, expired, revoked, unverified or inconsistent identities", async () => {
  await assert.rejects(resolvePrincipal(async () => null, new Headers()));
  await assert.rejects(
    resolvePrincipal(async () => {
      throw new Error("private transport");
    }, new Headers()),
    /unavailable/,
  );

  for (const mode of ["expired", "unverified", "mismatch"]) {
    await assert.rejects(
      resolvePrincipal(
        async () => ({
          user: {
            id: "a",
            email: "a@example.invalid",
            emailVerified: mode !== "unverified",
          },
          session: {
            id: "s",
            userId: mode === "mismatch" ? "b" : "a",
            expiresAt: new Date(mode === "expired" ? 0 : Date.now() + 10000),
          },
        }),
        new Headers(),
      ),
    );
  }
  let revoked = false;
  const reader = async () =>
    revoked
      ? null
      : {
          user: { id: "u", email: "u@example.invalid", emailVerified: true },
          session: {
            id: "s",
            userId: "u",
            expiresAt: new Date(Date.now() + 10000),
          },
        };
  await resolvePrincipal(reader, new Headers());
  revoked = true;
  await assert.rejects(resolvePrincipal(reader, new Headers()));
  assert.equal(permittedAuthEndpoint("POST", "/api/auth/sign-up/email"), false);
  assert.equal(
    permittedAuthEndpoint("POST", "/api/auth/sign-in/social"),
    false,
  );
  assert.equal(permittedAuthEndpoint("GET", "/api/auth/sign-out"), false);
  assert.equal(permittedAuthEndpoint("POST", "/api/auth/sign-out"), true);
});

test("Auth configuration never accepts owner/runtime/direct credentials or credential fallback", () => {
  const flags = Object.fromEntries(
    deniedCapabilities.map((key) => [key, false]),
  );
  const roleEvidence = {
    ...flags,
    current_role: "unitrally_auth_runtime",
    session_role: "unitrally_auth_runtime",
  };
  assertAuthRole([roleEvidence]);
  assert.throws(() => assertAuthRole([]));
  assert.throws(() =>
    assertAuthRole([{ ...roleEvidence, current_role: "neondb_owner" }]),
  );
  for (const flag of deniedCapabilities)
    assert.throws(() => assertAuthRole([{ ...roleEvidence, [flag]: true }]));
  const url =
    "postgresql://unitrally_auth_runtime:synthetic@ep-example-pooler.eu.neon.tech/neondb?sslmode=require";
  assert.equal(
    readAuthConnectionOptions({ DATABASE_URL_AUTH: url }).user,
    "unitrally_auth_runtime",
  );
  for (const user of ["neondb_owner", "unitrally_runtime", "cloud_admin"]) {
    assert.throws(() =>
      readAuthConnectionOptions({
        DATABASE_URL_AUTH: url.replace("unitrally_auth_runtime", user),
      }),
    );
  }
  assert.throws(() =>
    readAuthConnectionOptions({
      DATABASE_URL: url,
      DATABASE_URL_DIRECT: url,
    }),
  );
});

test("real pinned Better Auth/Drizzle adapter resolves and revokes synthetic sessions offline without signup", async () => {
  const db = new PGlite();
  try {
    await db.exec(loadPackage().migrations[0]!.sql);
    const secret = "offline-only-synthetic-secret-".repeat(3);
    const auth = createAuth(drizzle(db), {
      secret,
      origin: "https://unitrally.example.invalid",
      sessionExpiresIn: 3600,
      sessionUpdateAge: 600,
    });
    const context = await auth.$context;
    assert.equal(
      await context.options.databaseHooks?.user?.create?.before?.({
        email: "blocked@example.invalid",
        emailVerified: false,
      } as never),
      false,
    );
    await db.query(
      'INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES ($1,$2,$3,true)',
      ["synthetic-user", "Synthetic", "sample@example.invalid"],
    );
    await db.query(
      "INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
      ["synthetic-session", "synthetic-user", "synthetic-session-token"],
    );
    const token = "synthetic-session-token";
    const signature = createHmac("sha256", secret)
      .update(token)
      .digest("base64");
    const headers = new Headers({
      cookie: `${context.authCookies.sessionToken.name}=${encodeURIComponent(token + "." + signature)}`,
    });
    const p = await resolvePrincipal(
      (input) => auth.api.getSession(input),
      headers,
    );
    assert.equal(p.subject, "synthetic-user");
    const denied = await auth.handler(
      new Request("https://unitrally.example.invalid/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://unitrally.example.invalid",
        },
        body: JSON.stringify({
          name: "Blocked",
          email: "blocked@example.invalid",
          password: "synthetic-password",
        }),
      }),
    );
    assert.equal(denied.status, 404);
    headers.set("origin", "https://unitrally.example.invalid");
    const signedOut = await auth.handler(
      new Request("https://unitrally.example.invalid/api/auth/sign-out", {
        method: "POST",
        headers,
      }),
    );
    assert.equal(signedOut.status, 200);
    await assert.rejects(
      resolvePrincipal((input) => auth.api.getSession(input), headers),
    );
  } finally {
    await db.close();
  }
});
test("typed authorization keeps company/property grants paired and revocation immediate", () => {
  const s: AuthoritySnapshot = {
    subject: "u",
    companyId: company,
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
        companyId: company,
        scope: "property",
        propertyId: property,
        from: 0,
        to: null,
        revoked: false,
        permissions: ["property.read", "company.roles.manage"],
      },
    ],
  };
  assert.equal(permits(s, "u", company, property, "property.read", 1), true);
  assert.equal(permits(s, "u", other, property, "property.read", 1), false);
  assert.equal(permits(s, "u", company, other, "property.read", 1), false);
  assert.equal(
    permits(s, "u", company, property, "company.roles.manage", 1),
    false,
  );
  s.membership.revoked = true;
  assert.equal(permits(s, "u", company, property, "property.read", 1), false);
});

test("invitation binds verified recipient, denies replay/revoked inviter and rolls back audit failures", async () => {
  const p = await principal(),
    capability = invitationCapability();
  let state = { consumed: false, grants: 0, audits: 0 },
    failAudit = false,
    authorized = true,
    email = p.email;
  const transaction = async <T>(
    work: (tx: InvitationTransaction) => Promise<T>,
  ) => {
    const before = { ...state };
    try {
      return await work({
        lockByDigest: async () => ({
          id: "i",
          recipientEmail: email,
          digest: capability.digest,
          expiresAt: Date.now() + 10000,
          consumed: state.consumed,
          revoked: false,
          superseded: false,
        }),
        reauthorizeStoredIntent: async () => authorized,
        consumeAndGrant: async () => {
          state.consumed = true;
          state.grants++;
        },
        appendAudit: async () => {
          if (failAudit) throw new Error("audit unavailable");
          state.audits++;
        },
      });
    } catch (e) {
      state = before;
      throw e;
    }
  };
  email = "wrong@example.invalid";
  await assert.rejects(acceptInvitation(transaction, p, capability.token));
  email = p.email;
  authorized = false;
  await assert.rejects(acceptInvitation(transaction, p, capability.token));
  authorized = true;
  failAudit = true;
  await assert.rejects(acceptInvitation(transaction, p, capability.token));
  assert.deepEqual(state, { consumed: false, grants: 0, audits: 0 });
  failAudit = false;
  await acceptInvitation(transaction, p, capability.token);
  await assert.rejects(acceptInvitation(transaction, p, capability.token));
  assert.deepEqual(state, { consumed: true, grants: 1, audits: 1 });
});

test("transaction runner binds one handle, destroys on failure and never accepts missing role/authorization evidence", async () => {
  const p = await principal();
  let released: boolean | undefined,
    entered = false;
  const sql: string[] = [];
  const client = {
    query: async (q: string) => {
      sql.push(q);
      return {
        rows: q.includes("pg_backend_pid")
          ? [{ pid: 1, xid: "2" }]
          : q.includes(" AS allowed")
            ? [{ allowed: true }]
            : [],
      };
    },
    release: (destroy?: boolean) => {
      released = destroy;
    },
  };
  const config = {
    keyId: "offline",
    key: Buffer.alloc(32, 7),
    lifetimeSeconds: 30,
    database: "postgres",
  };
  await authenticatedTransaction(
    {
      acquire: async () => client,
      verify: async () => {},
      principal: p,
      companyId: company,
      permission: "property.read",
      context: config,
    },
    async (c) => {
      assert.equal(c, client);
      entered = true;
    },
  );
  assert.equal(entered, true);
  assert.equal(released, false);
  assert.equal(sql.at(-1), "COMMIT");
  entered = false;
  await assert.rejects(
    authenticatedTransaction(
      {
        acquire: async () => client,
        verify: async () => {
          throw new Error("role mismatch");
        },
        principal: p,
        companyId: company,
        permission: "property.read",
        context: config,
      },
      async () => {
        entered = true;
      },
    ),
  );
  assert.equal(entered, false);
  assert.equal(released, true);
  assert.equal(sql.at(-1), "ROLLBACK");
  await assert.rejects(
    authenticatedTransaction(
      {
        acquire: async () => client,
        verify: async () => {},
        principal: { ...p },
        companyId: company,
        permission: "property.read",
        context: config,
      },
      async () => {},
    ),
  );
});

test("offline PostgreSQL verifies MAC, live session/membership, property scope and transaction replay under FORCE RLS", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner;",
    );
    for (const m of loadPackage().migrations) await db.exec(m.sql);
    let candidate = readFileSync(
      new URL(
        "../../docs/02-management/security/milestone2-security-candidate.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await assert.rejects(db.exec(candidate), /OFFLINE CANDIDATE/);
    await db.exec("ROLLBACK");
    assert.equal(
      (
        await db.query(
          "SELECT rolname FROM pg_roles WHERE rolname='unitrally_auth_runtime'",
        )
      ).rows.length,
      0,
    );
    // Remove ONLY the deliberate execution interlock, inside isolated in-memory fixture.
    candidate = candidate
      .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
      .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO");
    await db.exec(candidate);
    await db.exec("RESET ROLE");
    const key = Buffer.alloc(32, 7);
    await db.query(
      "INSERT INTO unitrally_security.context_keys VALUES ('offline',$1,now()-interval '1 hour',now()+interval '1 hour',60)",
      [key],
    );
    await db.query(
      'INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES ($1,$2,$3,true)',
      ["synthetic-user", "Synthetic user", "sample@example.invalid"],
    );
    await db.query(
      "INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ($1,$2,$3,now()+interval '1 hour')",
      ["synthetic-session", "synthetic-user", "synthetic-test-token"],
    );
    await db.query(
      "INSERT INTO public.profiles(id,auth_issuer,auth_subject,display_name) VALUES ($1,'unitrally:better-auth','synthetic-user','Synthetic')",
      [profile],
    );
    await db.query(
      "INSERT INTO public.companies(id,name) VALUES ($1,'Synthetic A'),($2,'Synthetic B')",
      [company, other],
    );
    await db.query(
      "INSERT INTO public.properties(id,company_id,name) VALUES ($1,$2,'Synthetic A building'),($3,$4,'Synthetic B building')",
      [property, company, other, other],
    );
    await db.query(
      "INSERT INTO public.company_memberships(id,company_id,user_id,valid_from) VALUES ($1,$2,$3,now()-interval '1 hour')",
      [member, company, profile],
    );
    await db.query(
      "INSERT INTO public.roles(id,company_id,name) VALUES ($1,$2,'Synthetic explicit reader')",
      [role, company],
    );
    await db.exec(
      "INSERT INTO public.permissions VALUES ('property.read',1,'Synthetic test read')",
    );
    await db.query(
      "INSERT INTO public.role_permissions VALUES ($1,$2,'property.read')",
      [company, role],
    );
    await db.query(
      "INSERT INTO public.membership_roles(company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from) VALUES ($1,$2,$3,'property',$4,$5,now()-interval '1 hour')",
      [company, member, role, property, profile],
    );
    await db.exec("SET ROLE unitrally_runtime; BEGIN");
    assert.equal(
      (await db.query("SELECT * FROM public.properties")).rows.length,
      0,
    );
    const binding = (
      await db.query<{ pid: number; xid: string }>(
        "SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS xid",
      )
    ).rows[0]!;
    const envelope = signContext(
      await principal(),
      { companyId: company, permission: "property.read" },
      binding,
      { keyId: "offline", key, lifetimeSeconds: 30, database: "postgres" },
    );
    const bind = async (payload: string, mac: string) =>
      db.query(
        "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
        [payload, mac],
      );
    await bind(envelope.payload, envelope.mac);
    assert.deepEqual(
      (await db.query<{ id: string }>("SELECT id FROM public.properties")).rows,
      [{ id: property }],
    );
    // Authenticated but invalid envelopes: MAC validity alone grants nothing.
    for (const [index, value] of [
      [2, "other-user"],
      [3, "deleted-session"],
      [6, "other-database"],
      [7, "999999"],
      [8, "999999"],
      [9, "9999999999"],
      [10, "1"],
    ] as const) {
      const fields = JSON.parse(envelope.payload) as string[];
      fields[index] = value;
      const raw = JSON.stringify(fields);
      await bind(raw, createHmac("sha256", key).update(raw).digest("hex"));
      assert.equal(
        (await db.query("SELECT * FROM public.properties")).rows.length,
        0,
      );
    }
    await bind(envelope.payload.replace(company, other), envelope.mac);
    assert.equal(
      (await db.query("SELECT * FROM public.properties")).rows.length,
      0,
    );
    await bind(envelope.payload, "0".repeat(64));
    assert.equal(
      (await db.query("SELECT * FROM public.properties")).rows.length,
      0,
    );
    await db.exec("COMMIT; BEGIN");
    await bind(envelope.payload, envelope.mac);
    assert.equal(
      (await db.query("SELECT * FROM public.properties")).rows.length,
      0,
    );
    await db.exec("ROLLBACK; RESET ROLE");
    await db.query(
      "UPDATE public.company_memberships SET revoked_at=now() WHERE id=$1",
      [member],
    );
    await db.exec("SET ROLE unitrally_runtime; BEGIN");
    const next = (
      await db.query<{ pid: number; xid: string }>(
        "SELECT pg_backend_pid() AS pid,pg_current_xact_id()::text AS xid",
      )
    ).rows[0]!;
    const revoked = signContext(
      await principal(),
      { companyId: company, permission: "property.read" },
      next,
      { keyId: "offline", key, lifetimeSeconds: 30, database: "postgres" },
    );
    await bind(revoked.payload, revoked.mac);
    assert.equal(
      (await db.query("SELECT * FROM public.properties")).rows.length,
      0,
    );
    await db.exec("ROLLBACK");
    await db.exec("SET ROLE unitrally_runtime");
    assert.equal(
      (await db.query<{ role: string }>("SELECT current_user AS role")).rows[0]
        ?.role,
      "unitrally_runtime",
    );
    await assert.rejects(
      db.query("SELECT * FROM unitrally_auth.session"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("SELECT * FROM unitrally_security.context_keys"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("INSERT INTO public.companies(name) VALUES ('forbidden')"),
      /permission denied/,
    );
    await db.exec("SET ROLE unitrally_auth_runtime");
    assert.deepEqual((await db.query(authDataBoundaryCheck)).rows, [
      { exposed: 0 },
    ]);
    assert.equal(
      (await db.query("SELECT * FROM unitrally_auth.session")).rows.length,
      1,
    );
    await assert.rejects(
      db.query("SELECT * FROM public.company_memberships"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
