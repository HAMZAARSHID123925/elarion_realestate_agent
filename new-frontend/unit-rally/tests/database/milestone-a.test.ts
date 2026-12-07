import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { createAuth } from "../../src/server/auth/auth-factory";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { roleProposals } from "../../src/server/auth/role-proposals";
import { invitationCapability } from "../../src/server/auth/invitations";
import {
  challengeDigest,
  consumeDatabaseOwnership,
  enrollInvitedIdentity,
} from "../../src/server/auth/enrollment";
import {
  prepareCompany,
  activateCompany,
  revokeMembership,
  issueCompanyInvitation,
  getCompanyAccess,
} from "../../src/server/auth/company-operations";
import {
  runtimeDataBoundaryCheck,
  assertRuntimeDataBoundary,
} from "../../src/lib/db/security";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
const id = (n: number) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("Milestone A actual SQL: operator provisioning, ownership, idempotency, recovery, final-admin and audit boundaries", async (t) => {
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
    ]) {
      const candidate = readFileSync(
        new URL("../../docs/02-management/security/" + name, import.meta.url),
        "utf8",
      );
      // Embedded synthetic DB has no Neon settings/provider roles. Only target gate
      // differs; exercise the actual remaining SQL under a non-superuser operator.
      await db.exec(
        candidate
          .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
          .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
      );
    }
    await db.exec("RESET ROLE");
    const key = Buffer.alloc(32, 19),
      cap = invitationCapability(),
      challenge = invitationCapability();
    await db.query(
      "INSERT INTO unitrally_security.context_keys VALUES('test',$1,now()-interval '1 hour',now()+interval '1 hour',60)",
      [key],
    );
    await db.exec(`INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES ('operator','Synthetic operator','operator@example.invalid',true),('recipient','Synthetic admin','recipient@example.invalid',true),('replacement','Synthetic recovery','replacement@example.invalid',true);
   INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) SELECT id||'-session',id,id||'-fake-token',now()+interval '1 hour' FROM unitrally_auth."user";`);
    await db.query(
      "INSERT INTO unitrally_onboarding.recipes(id,approval_ref,permissions,valid_until) VALUES($1,'SYNTHETIC-APPROVAL-ONLY',$2,now()+interval '1 hour')",
      [id(2), [...roleProposals.companyAdministrator.permissions]],
    );
    await db.query(
      "INSERT INTO unitrally_onboarding.operators(subject,recipe_id,approval_ref,can_recover,valid_until) VALUES('operator',$1,'SYNTHETIC-OPERATOR-ONLY',true,now()+interval '1 hour')",
      [id(2)],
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
    const connection = {
      context: {
        keyId: "test",
        key,
        lifetimeSeconds: 30,
        database: "postgres",
      },
      acquire: async () => ({
        query: async (sql: string, values?: unknown[]) => ({
          rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
        }),
        release: () => {},
      }),
      verify: async () => {
        assert.equal(
          (await db.query<{ r: string }>("SELECT current_user AS r")).rows[0]
            ?.r,
          "unitrally_runtime",
        );
      },
    };
    const operator = await principal("operator"),
      recipient = await principal("recipient"),
      replacement = await principal("replacement");
    const intent = {
      companyId: id(1),
      requestId: id(3),
      email: "recipient@example.invalid",
      name: "Synthetic pilot",
      recipeId: id(2),
      capabilityDigest: cap.digest,
      expiresAt: new Date(Date.now() + 1800000),
      kind: "create" as const,
      reasonRef: "SYNTHETIC-INITIAL",
    };
    await db.exec("SET ROLE unitrally_runtime");
    await t.test(
      "customer identity is not a provisioning operator; exact staging retries only",
      async () => {
        await assert.rejects(prepareCompany(connection, recipient, intent));
        assert.equal(await prepareCompany(connection, operator, intent), id(3));
        assert.equal(await prepareCompany(connection, operator, intent), id(3));
        await assert.rejects(
          prepareCompany(connection, operator, {
            ...intent,
            name: "Different company",
          }),
        );
        await assert.rejects(
          activateCompany(connection, replacement, id(1), cap.token),
        );
      },
    );
    await t.test(
      "actual stored challenge binds recipient and capability, denies forgery and replay",
      async () => {
        await db.exec("SET ROLE unitrally_auth_runtime");
        const rows = (
          await db.query<{ recipient_email: string }>(
            "SELECT * FROM unitrally_security.begin_ownership($1,$2)",
            [cap.token, challengeDigest(challenge.token)],
          )
        ).rows;
        assert.equal(rows[0]?.recipient_email, "recipient@example.invalid");
        const consume = async (token: string, digest: string) =>
          (
            await db.query<Record<string, unknown>>(
              "SELECT * FROM unitrally_security.consume_ownership($1,$2)",
              [token, digest],
            )
          ).rows;
        await assert.rejects(
          consumeDatabaseOwnership(
            consume,
            cap.token,
            invitationCapability().token,
          ),
        );
        const proof = await consumeDatabaseOwnership(
          consume,
          cap.token,
          challenge.token,
        );
        assert.equal(proof.email, "recipient@example.invalid");
        await assert.rejects(
          consumeDatabaseOwnership(consume, cap.token, challenge.token),
        );
        await assert.rejects(
          db.query("SELECT * FROM unitrally_onboarding.operators"),
          /permission denied/,
        );
        await db.exec("SET ROLE unitrally_runtime");
      },
    );
    await t.test(
      "audit failure rolls back company/profile/membership/grants/request completion",
      async () => {
        await db.exec(
          "RESET ROLE; REVOKE INSERT ON public.audit_events FROM unitrally_onboarding_owner; SET ROLE unitrally_runtime",
        );
        await assert.rejects(
          activateCompany(connection, recipient, id(1), cap.token),
        );
        await db.exec("RESET ROLE");
        assert.equal(
          (await db.query("SELECT * FROM public.companies")).rows.length,
          0,
        );
        assert.equal(
          (await db.query("SELECT * FROM public.company_memberships")).rows
            .length,
          0,
        );
        assert.equal(
          (
            await db.query<{ completed_at: unknown }>(
              "SELECT completed_at FROM public.provisioning_requests",
            )
          ).rows[0]?.completed_at,
          null,
        );
        await db.exec(
          "GRANT INSERT ON public.audit_events TO unitrally_onboarding_owner; SET ROLE unitrally_runtime",
        );
      },
    );
    await t.test(
      "first administrator activates once; retry never duplicates company, grants or audit",
      async () => {
        assert.equal(
          (await activateCompany(connection, recipient, id(1), cap.token))
            .companyId,
          id(1),
        );
        assert.equal(
          (await activateCompany(connection, recipient, id(1), cap.token))
            .companyId,
          id(1),
        );
        await assert.rejects(
          activateCompany(connection, recipient, id(9), cap.token),
        );
        await db.exec("RESET ROLE");
        assert.equal(
          (await db.query("SELECT * FROM public.companies")).rows.length,
          1,
        );
        assert.equal(
          (await db.query("SELECT * FROM public.membership_roles")).rows.length,
          1,
        );
        assert.equal(
          (
            await db.query(
              "SELECT * FROM public.audit_events WHERE action='company.create.activate'",
            )
          ).rows.length,
          1,
        );
        assert.equal(
          (await db.query("SELECT * FROM public.role_permissions")).rows.length,
          5,
        );
        await db.exec("SET ROLE unitrally_runtime");
      },
    );
    const staffInvitation = invitationCapability();
    await t.test(
      "self-access is company-bound and current; archived grants cannot issue invitations",
      async () => {
        const access = await getCompanyAccess(connection, recipient, id(1));
        assert.equal(access.scopes.length, 5);
        await assert.rejects(getCompanyAccess(connection, operator, id(1)));
        await assert.rejects(getCompanyAccess(connection, recipient, id(99)));
        await db.exec("RESET ROLE");
        const adminRole = (
          await db.query<{ id: string }>("SELECT id FROM public.roles")
        ).rows[0]!.id;
        await db.exec(
          "UPDATE public.roles SET archived_at=now(); SET ROLE unitrally_runtime",
        );
        assert.equal(
          (await getCompanyAccess(connection, recipient, id(1))).scopes.length,
          0,
        );
        const inviteIntent = {
          companyId: id(1),
          requestId: id(8),
          email: "staff@example.invalid",
          capabilityDigest: staffInvitation.digest,
          roleId: adminRole,
          propertyId: null,
          validFrom: new Date(),
          validTo: null,
          expiresAt: new Date(Date.now() + 60000),
          delegated: false,
        };
        await assert.rejects(
          issueCompanyInvitation(connection, recipient, inviteIntent),
        );
        await db.exec(
          "RESET ROLE; UPDATE public.roles SET archived_at=NULL; SET ROLE unitrally_runtime",
        );
        assert.equal(
          await issueCompanyInvitation(connection, recipient, inviteIntent),
          id(8),
        );
        assert.equal(
          await issueCompanyInvitation(connection, recipient, inviteIntent),
          id(8),
        );
        await assert.rejects(
          issueCompanyInvitation(connection, recipient, {
            ...inviteIntent,
            email: "other@example.invalid",
          }),
        );
      },
    );
    await t.test(
      "stored ownership consumption and real SDK credential creation roll back together",
      async () => {
        const challenge = invitationCapability(),
          sdk = drizzle(db);
        await db.exec("SET ROLE unitrally_auth_runtime");
        await db.query(
          "SELECT * FROM unitrally_security.begin_ownership($1,$2)",
          [staffInvitation.token, challengeDigest(challenge.token)],
        );
        const enroll = () =>
          sdk.transaction(async (tx) => {
            const proof = await consumeDatabaseOwnership(
              async (token, digest) => {
                const { sql } = await import("drizzle-orm");
                return (
                  await tx.execute(
                    sql`SELECT * FROM unitrally_security.consume_ownership(${token}::text,${digest}::text)`,
                  )
                ).rows;
              },
              staffInvitation.token,
              challenge.token,
            );
            return enrollInvitedIdentity(
              createAuth(tx, {
                secret: "synthetic-local-test-secret-".repeat(3),
                origin: "https://unitrally.example.invalid",
              }),
              proof,
              "Synthetic staff",
              "synthetic long staff password",
            );
          });
        await db.exec(
          "RESET ROLE; REVOKE INSERT ON unitrally_auth.account FROM unitrally_auth_runtime; SET ROLE unitrally_auth_runtime",
        );
        await assert.rejects(enroll());
        assert.equal(
          (
            await db.query(
              "SELECT id FROM unitrally_auth.\"user\" WHERE email='staff@example.invalid'",
            )
          ).rows.length,
          0,
        );
        await db.exec(
          "RESET ROLE; GRANT INSERT ON unitrally_auth.account TO unitrally_auth_runtime; SET ROLE unitrally_auth_runtime",
        );
        assert.ok((await enroll()).subject);
        await assert.rejects(enroll());
        await db.exec("RESET ROLE");
        assert.equal(
          (await db.query("SELECT id FROM public.company_memberships")).rows
            .length,
          1,
        );
        await db.exec("SET ROLE unitrally_runtime");
      },
    );
    await t.test(
      "durable rate limit is atomic across queued requests and discloses no raw address",
      async () => {
        await db.exec("SET ROLE unitrally_auth_runtime");
        const answers = await Promise.all(
          Array.from({ length: 6 }, () =>
            db.query<{ allowed: boolean }>(
              "SELECT unitrally_security.take_rate_limit($1,'/api/auth/sign-in/email') AS allowed",
              ["a".repeat(64)],
            ),
          ),
        );
        assert.equal(
          answers.filter((a) => a.rows[0]?.allowed === true).length,
          5,
        );
        assert.equal(
          (
            await db.query<{ allowed: boolean }>(
              "SELECT unitrally_security.take_rate_limit($1,'unreviewed') AS allowed",
              ["a".repeat(64)],
            )
          ).rows[0]?.allowed,
          false,
        );
        await db.exec("SET ROLE unitrally_runtime");
        assertRuntimeDataBoundary(
          (await db.query(runtimeDataBoundaryCheck)).rows,
        );
        await db.exec(
          "RESET ROLE; GRANT SELECT ON public.audit_events TO unitrally_runtime; SET ROLE unitrally_runtime",
        );
        const drift = (await db.query(runtimeDataBoundaryCheck)).rows;
        assert.throws(() => assertRuntimeDataBoundary(drift));
        await db.exec(
          "RESET ROLE; REVOKE SELECT ON public.audit_events FROM unitrally_runtime; SET ROLE unitrally_runtime",
        );
      },
    );
    let member = "";
    await t.test(
      "final-admin removal fails atomically; raw runtime DML cannot bypass it",
      async () => {
        await db.exec("RESET ROLE");
        member = (
          await db.query<{ id: string }>(
            "SELECT id FROM public.company_memberships",
          )
        ).rows[0]!.id;
        await db.exec("SET ROLE unitrally_runtime");
        await assert.rejects(
          revokeMembership(connection, recipient, id(1), member),
        );
        await assert.rejects(
          db.query("UPDATE public.company_memberships SET revoked_at=now()"),
          /permission denied/,
        );
        await db.exec("RESET ROLE");
        assert.equal(
          (
            await db.query<{ revoked_at: unknown }>(
              "SELECT revoked_at FROM public.company_memberships",
            )
          ).rows[0]?.revoked_at,
          null,
        );
        await db.exec("SET ROLE unitrally_runtime");
      },
    );
    await t.test(
      "explicit operator recovery adds verified replacement without restoring revoked accounts",
      async () => {
        const recovery = invitationCapability();
        await prepareCompany(connection, operator, {
          ...intent,
          requestId: id(4),
          email: "replacement@example.invalid",
          capabilityDigest: recovery.digest,
          kind: "recovery",
          reasonRef: "SYNTHETIC-RECOVERY",
        });
        await db.exec(
          "RESET ROLE; UPDATE unitrally_onboarding.operators SET revoked_at=now(); SET ROLE unitrally_runtime",
        );
        await assert.rejects(
          activateCompany(connection, replacement, id(1), recovery.token),
        );
        await db.exec(
          "RESET ROLE; UPDATE unitrally_onboarding.operators SET revoked_at=NULL; SET ROLE unitrally_runtime",
        );
        await activateCompany(connection, replacement, id(1), recovery.token);
        await revokeMembership(connection, replacement, id(1), member);
        await assert.rejects(
          revokeMembership(connection, recipient, id(1), member),
        );
        await assert.rejects(
          activateCompany(connection, recipient, id(1), cap.token),
        );
        await db.exec("RESET ROLE");
        assert.equal(
          (
            await db.query(
              "SELECT * FROM public.audit_events WHERE action='company.members.revoke'",
            )
          ).rows.length,
          1,
        );
        await db.exec("SET ROLE unitrally_runtime");
      },
    );
    await t.test(
      "restricted roles have no private data, key, owner-role or unapproved function access",
      async () => {
        await assert.rejects(
          db.query("SELECT * FROM unitrally_onboarding.recipes"),
          /permission denied/,
        );
        await assert.rejects(
          db.query("SELECT * FROM unitrally_security.context_keys"),
          /permission denied/,
        );
        await assert.rejects(
          db.query("SELECT unitrally_onboarding.enrollment_intent('fake')"),
          /permission denied/,
        );
        const bypass = (
          await db.query<{ bad: number }>(
            "SELECT count(*)::int AS bad FROM pg_roles WHERE rolname IN ('unitrally_runtime','unitrally_auth_runtime','unitrally_onboarding_owner') AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb)",
          )
        ).rows;
        assert.equal(bypass[0]?.bad, 0);
      },
    );
  } finally {
    await db.close();
  }
});
