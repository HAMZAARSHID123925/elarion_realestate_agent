import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { compilePhase1Activation } from "../../scripts/phase1-activation-plan";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { createPreparedOperations } from "../../src/server/activation/operations";
import type { SessionReader } from "../../src/server/auth/session-contract";
import { verifyActivation } from "../../scripts/lib/phase1-activation-execution";

test("one offline A/B/C plan retains exact gates, ordered hashes and atomic tracking without activation operations", () => {
  const { plan, sql } = compilePhase1Activation();
  assert.equal(plan.executionSupported, false);
  assert.equal(plan.files.length, 7);
  assert.equal((sql.match(/^BEGIN ISOLATION/gm) ?? []).length, 1);
  assert.equal((sql.match(/^COMMIT;/gm) ?? []).length, 0);
  assert.equal((sql.match(/DO \$gate\$/g) ?? []).length, 7);
  assert.match(sql, /PHASE1_FINAL_ACTIVATION/);
  assert.doesNotMatch(
    sql,
    /REVOKE TEMPORARY|ALTER ROLE \w+ LOGIN|PASSWORD\s+'/i,
  );
  assert.equal(compilePhase1Activation().sql, sql);
});

test("whole A/B/C assembly and tracking roll back together; actual objects install offline without owner escalation", async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner; CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(hash text,created_at bigint)",
    );
    const foundation = loadPackage();
    for (const m of foundation.migrations) {
      await db.exec(m.sql);
      await db.query<Record<string, unknown>>(
        "INSERT INTO drizzle.__drizzle_migrations VALUES($1,$2)",
        [m.sha256, m.when],
      );
    }
    const { sql, plan } = compilePhase1Activation();
    await db.query<Record<string, unknown>>(
      "SELECT set_config('neon.project_id',$1,false),set_config('neon.branch_id',$2,false)",
      [plan.target.project, plan.target.branch],
    );
    // Embedded backend is named postgres, not Neon. ONLY provider identity gates
    // are removed in this fixture; production assembly retains all six gates.
    const embedded = sql
      .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/g, "")
      .replaceAll("ON DATABASE neondb TO", "ON DATABASE postgres TO");
    await db.exec(embedded);
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT * FROM drizzle.security_activation_batches",
        )
      ).rows.length,
      5,
    );
    await db.exec("ROLLBACK");
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT 1 FROM pg_namespace WHERE nspname='unitrally_staff'",
        )
      ).rows.length,
      0,
    );
    await db.exec(embedded);
    const rows = (
      await db.query<{ package_id: string; content_sha256: string }>(
        "SELECT package_id,content_sha256 FROM drizzle.security_activation_batches ORDER BY package_id",
      )
    ).rows;
    assert.equal(
      rows.find((r) => r.package_id === "PHASE1_FINAL_ACTIVATION")
        ?.content_sha256,
      plan.bundleHash,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT 1 FROM pg_roles WHERE rolname LIKE 'unitrally_%' AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication)",
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','unitrally_auth','unitrally_staff') AND c.relkind='r' AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)",
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname LIKE 'unitrally_%' AND 0=ANY(p.polroles)",
        )
      ).rows.length,
      0,
    );
    await db.exec("COMMIT");
    await verifyActivation({
      query: async (sql, values) => {
        const rows = (await db.query<Record<string, unknown>>(sql, values))
          .rows;
        // Embedded DB identity differs; production still requires neondb. Hashes
        // and real catalog/ACL evidence are never replaced in this fixture.
        if (sql.includes("AS history"))
          for (const row of rows[0]!.history as unknown[][]) {
            assert.equal((row[2] as { database: string }).database, "postgres");
            (row[2] as { database: string }).database = "neondb";
          }
        return { rows };
      },
    });
    assert.deepEqual(
      (
        await db.query<{ hash: string }>(
          "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY created_at",
        )
      ).rows.map((r) => r.hash),
      foundation.migrations.map((m) => m.sha256),
    );
    await db.exec(`RESET ROLE;
      INSERT INTO public.companies(id,name) VALUES('60000000-0000-4000-8000-000000000001','Synthetic worker company');
      INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES('worker-inviter','Synthetic inviter','inviter@example.invalid',true);
      INSERT INTO public.profiles(id,auth_issuer,auth_subject,display_name) VALUES('60000000-0000-4000-8000-000000000002','unitrally:better-auth','worker-inviter','Synthetic inviter');
      INSERT INTO public.company_memberships(id,company_id,user_id,valid_from) VALUES('60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002',now()-interval '1 hour');
      INSERT INTO public.roles(id,company_id,name) VALUES('60000000-0000-4000-8000-000000000005','60000000-0000-4000-8000-000000000001','Synthetic admin');
      INSERT INTO public.permissions(key,catalog_version,description) VALUES('company.members.invite',1,'Synthetic'),('company.roles.manage',1,'Synthetic');
      INSERT INTO public.role_permissions(company_id,role_id,permission_key) SELECT '60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000005',key FROM public.permissions;
      INSERT INTO public.membership_roles(company_id,membership_id,role_id,scope_type,granted_by,valid_from) VALUES('60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000005','company','60000000-0000-4000-8000-000000000002',now()-interval '1 hour');
      INSERT INTO public.invitations(id,company_id,inviter_membership_id,recipient_email,token_digest,dedupe_key,expires_at) VALUES('60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000003','recipient@example.invalid','synthetic-digest','synthetic-worker',now()+interval '1 hour');
      INSERT INTO public.invitation_grants(company_id,invitation_id,role_id,scope_type,grant_valid_from) VALUES('60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000005','company',now());
      INSERT INTO unitrally_staff.invitation_outbox(company_id,request_id,key_id,nonce,ciphertext,tag) VALUES('60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000004','synthetic',decode(repeat('00',12),'hex'),decode('00','hex'),decode(repeat('00',16),'hex'));
      SET ROLE unitrally_mail_runtime;`);
    await assert.rejects(
      db.query<Record<string, unknown>>(
        "SELECT * FROM unitrally_staff.invitation_outbox",
      ),
    );
    await assert.rejects(
      db.query<Record<string, unknown>>("SELECT * FROM unitrally_auth.account"),
    );
    const lease = "60000000-0000-4000-8000-000000000008",
      request = "60000000-0000-4000-8000-000000000004";
    assert.ok(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.claim_delivery($1::uuid) AS result",
          [lease],
        )
      ).rows[0]?.result,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.claim_delivery($1::uuid) AS result",
          [lease],
        )
      ).rows[0]?.result,
      null,
    );
    assert.ok(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.delivery_intent($1::uuid,$2::uuid) AS result",
          [request, lease],
        )
      ).rows[0]?.result,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.delivery_intent($1::uuid,$2::uuid) AS result",
          [request, "60000000-0000-4000-8000-000000000009"],
        )
      ).rows[0]?.result,
      null,
    );
    await db.exec(
      "RESET ROLE; UPDATE public.company_memberships SET revoked_at=now(); SET ROLE unitrally_mail_runtime;",
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.delivery_intent($1::uuid,$2::uuid) AS result",
          [request, lease],
        )
      ).rows[0]?.result,
      null,
    );
    assert.equal(
      (
        await db.query<Record<string, unknown>>(
          "SELECT unitrally_staff.finish_delivery($1::uuid,$2::uuid,'suppressed') AS result",
          [request, lease],
        )
      ).rows[0]?.result,
      true,
    );
  } finally {
    await db.close();
  }
});

test("prepared cross-module composition reloads session per call and rejects invalid/expired identities before checkout", async () => {
  let reads = 0,
    checkouts = 0,
    outboxes = 0,
    active = true;
  const readSession: SessionReader = async (input) => {
    reads++;
    assert.deepEqual(input.query, {
      disableCookieCache: true,
      disableRefresh: true,
    });
    return active
      ? {
          user: {
            id: "synthetic",
            email: "synthetic@example.invalid",
            emailVerified: true,
          },
          session: {
            id: "session",
            userId: "synthetic",
            expiresAt: new Date(Date.now() + 60000),
          },
        }
      : null;
  };
  const app = createPreparedOperations({
    readSession,
    connection: {
      context: {
        keyId: "offline",
        key: Buffer.alloc(32, 8),
        database: "postgres",
        lifetimeSeconds: 30,
      },
      acquire: async () => {
        checkouts++;
        throw new Error("Synthetic unavailable transport");
      },
      verify: async () => {
        throw new Error("No connection");
      },
    },
    outboxForCompany: () => {
      outboxes++;
      return null;
    },
  });
  await assert.rejects(app.listBuildings(new Headers(), {}));
  await assert.rejects(app.mutateBuilding(new Headers(), {}));
  await assert.rejects(app.listStaff(new Headers(), {}));
  await assert.rejects(app.mutateStaff(new Headers(), { companyId: "forged" }));
  await assert.rejects(app.dashboard(new Headers(), {}));
  assert.equal(reads, 5);
  assert.equal(checkouts, 0);
  assert.equal(outboxes, 0);
  active = false;
  await assert.rejects(
    app.dashboard(new Headers(), {
      companyId: "60000000-0000-4000-8000-000000000001",
      view: "executive",
    }),
    /Authentication required/,
  );
  assert.equal(reads, 6);
  assert.equal(checkouts, 0);
});
