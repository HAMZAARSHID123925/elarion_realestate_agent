import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createDecipheriv } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { permissionKeys } from "../../src/server/auth/permission-contract";
import {
  resolvePrincipal,
  type Principal,
} from "../../src/server/auth/session-contract";
import {
  signContext,
  type DatabasePurpose,
} from "../../src/server/auth/identity-context";
import { invitationCapability } from "../../src/server/auth/invitations";
import { acceptInvitedMembership } from "../../src/server/auth/accept-membership";
import { createStaffPostgresRepository } from "../../src/server/staff/postgres-repository";
import { createEncryptedInvitationOutbox } from "../../src/server/staff/invitation-outbox";
import {
  staffCommand,
  staffQuery,
  dashboardQuery,
} from "../../src/lib/staff/contracts";
const id = (n: number) =>
  `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("staff contracts require scope, current versions and explicit intervals; reject client digests and manager membership changes", () => {
  const c = {
    companyId: id(1),
    requestId: id(80),
    operation: "assign",
    membershipId: id(9),
    expectedVersion: 1,
    propertyId: id(20),
    roleId: id(13),
    validFrom: new Date().toISOString(),
    validTo: null,
  };
  assert.ok(staffCommand.safeParse(c).success);
  for (const bad of [
    { ...c, validTo: undefined },
    { ...c, expectedVersion: undefined },
    { ...c, capabilityDigest: "client-supplied" },
    { ...c, delegated: true, propertyId: null },
  ])
    assert.equal(staffCommand.safeParse(bad).success, false);
  assert.equal(
    staffCommand.safeParse({
      ...c,
      delegated: true,
      operation: "suspend",
      reason: "Synthetic",
    }).success,
    false,
  );
  assert.equal(
    staffQuery.safeParse({ companyId: id(1), mode: "property" }).success,
    false,
  );
});
test("Milestone C actual SQL: scoped staff, invitations, revocation, audit and dashboard counts offline", async (t) => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  try {
    await db.exec(
      "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE postgres TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner;",
    );
    for (const m of loadPackage().migrations) await db.exec(m.sql);
    for (const file of [
      "milestone2-security-candidate.sql",
      "milestone2b-invitation-candidate.sql",
      "milestone-a-onboarding-candidate.sql",
      "milestone-b-buildings-candidate.sql",
      "milestone-c-staff-candidate.sql",
    ]) {
      await db.exec(
        readFileSync(
          new URL("../../docs/02-management/security/" + file, import.meta.url),
          "utf8",
        )
          .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
          .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO"),
      );
    }
    await db.exec("RESET ROLE");
    const key = Buffer.alloc(32, 31);
    await db.query(
      "INSERT INTO unitrally_security.context_keys VALUES('test',$1,now()-interval '1 hour',now()+interval '1 hour',60)",
      [key],
    );
    await db.exec(`INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES('admin','Synthetic Admin','admin@example.invalid',true),('manager','Synthetic Manager','manager@example.invalid',true),('target','Synthetic Staff','target@example.invalid',true),('foreign','Synthetic Foreign','foreign@example.invalid',true),('invitee','Synthetic Invitee','invitee@example.invalid',true);
   INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) SELECT id||'-session',id,id||'-synthetic',now()+interval '1 hour' FROM unitrally_auth."user";
   INSERT INTO public.companies(id,name) VALUES('${id(1)}','Synthetic A'),('${id(2)}','Synthetic B');
   INSERT INTO public.profiles(id,auth_issuer,auth_subject,display_name) VALUES('${id(3)}','unitrally:better-auth','admin','Synthetic Ayesha'),('${id(4)}','unitrally:better-auth','manager','Synthetic Bilal'),('${id(5)}','unitrally:better-auth','target','Synthetic Sana'),('${id(6)}','unitrally:better-auth','foreign','Synthetic Foreign');
   INSERT INTO public.company_memberships(id,company_id,user_id,valid_from) VALUES('${id(7)}','${id(1)}','${id(3)}',now()-interval '1 hour'),('${id(8)}','${id(1)}','${id(4)}',now()-interval '1 hour'),('${id(9)}','${id(1)}','${id(5)}',now()-interval '1 hour'),('${id(10)}','${id(2)}','${id(6)}',now()-interval '1 hour');
   INSERT INTO public.roles(id,company_id,name) VALUES('${id(11)}','${id(1)}','Synthetic admin only'),('${id(12)}','${id(1)}','Synthetic manager only'),('${id(13)}','${id(1)}','Synthetic property reader'),('${id(14)}','${id(1)}','Synthetic forbidden role'),('${id(15)}','${id(1)}','Synthetic duplicate read');
   INSERT INTO public.properties(id,company_id,name,archived_at) VALUES('${id(20)}','${id(1)}','Synthetic Karachi',NULL),('${id(21)}','${id(1)}','Synthetic Lahore',NULL),('${id(22)}','${id(1)}','Synthetic archived',now()),('${id(23)}','${id(2)}','Synthetic foreign',NULL);
   INSERT INTO public.blocks(id,company_id,property_id,name,archived_at) VALUES('${id(25)}','${id(1)}','${id(20)}','Synthetic archived block',now());
   INSERT INTO public.floors(id,company_id,property_id,label,block_id) VALUES('${id(30)}','${id(1)}','${id(20)}','Ground',NULL),('${id(31)}','${id(1)}','${id(20)}','First','${id(25)}'),('${id(32)}','${id(2)}','${id(23)}','Ground',NULL),('${id(33)}','${id(1)}','${id(22)}','Ground',NULL),('${id(34)}','${id(1)}','${id(21)}','Ground',NULL);
   INSERT INTO public.units(id,company_id,property_id,floor_id,unit_number,archived_at) VALUES('${id(40)}','${id(1)}','${id(20)}','${id(30)}','A1',NULL),('${id(41)}','${id(1)}','${id(20)}','${id(31)}','A2',NULL),('${id(42)}','${id(1)}','${id(22)}','${id(33)}','A1',NULL),('${id(43)}','${id(1)}','${id(20)}','${id(30)}','A3',now()),('${id(44)}','${id(2)}','${id(23)}','${id(32)}','A1',NULL),('${id(45)}','${id(1)}','${id(21)}','${id(34)}','A1',NULL);`);
    await db.exec(
      `INSERT INTO public.floors(id,company_id,property_id,label,archived_at) VALUES('${id(35)}','${id(1)}','${id(21)}','Archived floor',now()); INSERT INTO public.units(id,company_id,property_id,floor_id,unit_number) VALUES('${id(46)}','${id(1)}','${id(21)}','${id(35)}','Hidden-archived-parent');`,
    );
    for (const key of permissionKeys) {
      await db.query(
        "INSERT INTO public.permissions(key,catalog_version,description) VALUES($1,1,'Synthetic only')",
        [key],
      );
      await db.query(
        "INSERT INTO public.role_permissions(company_id,role_id,permission_key) VALUES($1,$2,$3)",
        [id(1), id(11), key],
      );
    }
    for (const role of [12, 13, 15])
      for (const permission of [
        "property.read",
        "unit.read",
        role === 15 ? "dashboard.executive.read" : "dashboard.property.read",
        ...(role === 12 ? ["property.access.delegate"] : []),
      ])
        await db.query(
          "INSERT INTO public.role_permissions(company_id,role_id,permission_key) VALUES($1,$2,$3)",
          [id(1), id(role), permission],
        );
    await db.exec(`INSERT INTO public.role_permissions VALUES('${id(1)}','${id(14)}','company.roles.manage');
   INSERT INTO public.membership_roles(id,company_id,membership_id,role_id,scope_type,property_id,granted_by,valid_from) VALUES('${id(50)}','${id(1)}','${id(7)}','${id(11)}','company',NULL,'${id(3)}',now()-interval '1 hour'),('${id(51)}','${id(1)}','${id(8)}','${id(12)}','property','${id(20)}','${id(3)}',now()-interval '1 hour'),('${id(52)}','${id(1)}','${id(9)}','${id(13)}','property','${id(21)}','${id(3)}',now()-interval '1 hour'),('${id(53)}','${id(1)}','${id(7)}','${id(15)}','company',NULL,'${id(3)}',now()-interval '1 hour');
   INSERT INTO public.delegation_authorities(id,company_id,membership_id,property_id,granted_by,valid_from) VALUES('${id(60)}','${id(1)}','${id(8)}','${id(20)}','${id(3)}',now()-interval '1 hour');
   INSERT INTO public.delegation_allowed_roles VALUES('${id(1)}','${id(60)}','${id(13)}');
   INSERT INTO public.delegation_allowed_permissions SELECT '${id(1)}','${id(60)}',permission_key FROM public.role_permissions WHERE role_id='${id(13)}';`);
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
    let lease = Promise.resolve();
    const connection = {
      context: {
        keyId: "test",
        key,
        lifetimeSeconds: 30,
        database: "postgres",
      },
      acquire: async () => {
        const previous = lease;
        let releaseLease!: () => void;
        lease = new Promise<void>((r) => {
          releaseLease = r;
        });
        await previous;
        return {
          query: async (sql: string, values?: unknown[]) => ({
            rows: (await db.query<Record<string, unknown>>(sql, values)).rows,
          }),
          release: () => releaseLease(),
        };
      },
      verify: async () => {
        assert.equal(
          (await db.query<{ r: string }>("SELECT current_user r")).rows[0]?.r,
          "unitrally_runtime",
        );
      },
    };
    const adminPrincipal = await principal("admin"),
      managerPrincipal = await principal("manager"),
      targetPrincipal = await principal("target");
    const admin = createStaffPostgresRepository(connection, adminPrincipal),
      manager = createStaffPostgresRepository(connection, managerPrincipal),
      target = createStaffPostgresRepository(connection, targetPrincipal);
    const query = (mode: "company" | "property", extra = {}) =>
      staffQuery.parse({ companyId: id(1), mode, ...extra });
    const cmd = (operation: string, extra = {}) =>
      staffCommand.parse({
        companyId: id(1),
        requestId: id(80),
        operation,
        ...extra,
      });
    const version = async (member = id(9)) =>
      (await admin.list(query("company"))).members.find((m) => m.id === member)!
        .version;
    async function rpc(
      actor: Principal,
      purpose: DatabasePurpose,
      q: Record<string, unknown>,
    ) {
      const client = await connection.acquire();
      try {
        await client.query("BEGIN");
        const b = (
          await client.query(
            "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
          )
        ).rows[0]!;
        const e = signContext(
          actor,
          { companyId: id(1), permission: purpose },
          { pid: Number(b.pid), xid: String(b.xid) },
          connection.context,
        );
        await client.query(
          "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
          [e.payload, e.mac],
        );
        const r = await client.query(
          "SELECT unitrally_staff.mutate($1::jsonb) result",
          [JSON.stringify(q)],
        );
        await client.query("COMMIT");
        return r;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
    await db.exec("SET ROLE unitrally_runtime");
    await t.test(
      "directory minimizes profiles; managers get exact scoped resolver, never company directory or foreign members",
      async () => {
        const page = await admin.list(query("company"));
        assert.equal(page.total, 3);
        assert.equal(page.auditAvailable, false);
        assert.equal("email" in page.members[0]!, false);
        await assert.rejects(manager.list(query("company")));
        const empty = await manager.list(
          query("property", { propertyId: id(20) }),
        );
        assert.equal(empty.total, 0);
        assert.equal(empty.capabilities.directory, false);
        const one = await manager.list(
          query("property", { propertyId: id(20), targetId: id(9) }),
        );
        assert.equal(one.total, 1);
        assert.equal(one.members[0]?.grants.length, 0);
        assert.equal(
          (
            await manager.list(
              query("property", { propertyId: id(20), targetId: id(10) }),
            )
          ).total,
          0,
        );
        await assert.rejects(
          manager.list(query("property", { propertyId: id(21) })),
        );
      },
    );
    await t.test(
      "dashboards intersect explicit keys and reads, exclude archived ancestors and deduplicate grants",
      async () => {
        const exec = await admin.overview(
          dashboardQuery.parse({ companyId: id(1), view: "executive" }),
        );
        assert.equal(exec.activeBuildings, 2);
        assert.equal(exec.activeUnits, 2);
        const scoped = await manager.overview(
          dashboardQuery.parse({ companyId: id(1), view: "property" }),
        );
        assert.equal(scoped.activeBuildings, 1);
        assert.equal(scoped.activeUnits, 1);
        assert.equal(scoped.properties[0]?.id, id(20));
        await assert.rejects(
          manager.overview(
            dashboardQuery.parse({ companyId: id(1), view: "executive" }),
          ),
        );
        assert.equal(
          (
            await manager.overview(
              dashboardQuery.parse({
                companyId: id(1),
                view: "property",
                propertyId: id(21),
              }),
            )
          ).activeBuildings,
          0,
        );
        await assert.rejects(
          admin.overview(
            dashboardQuery.parse({ companyId: id(2), view: "executive" }),
          ),
        );
      },
    );
    await t.test(
      "manager assignment uses explicit ceiling, rejects self/admin/cross-property/cross-company targets and stale duplicates",
      async () => {
        const base = {
          delegated: true,
          propertyId: id(20),
          membershipId: id(9),
          expectedVersion: await version(),
          roleId: id(13),
          validFrom: new Date(Date.now() - 1000).toISOString(),
          validTo: null,
        };
        for (const extra of [
          { membershipId: id(8), expectedVersion: 1 },
          { roleId: id(14) },
          { roleId: id(12) },
          { roleId: id(11) },
          { propertyId: id(21) },
          { membershipId: id(10), expectedVersion: 1 },
        ])
          await assert.rejects(
            manager.mutate(cmd("assign", { ...base, ...extra })),
          );
        await manager.mutate(cmd("assign", base));
        await assert.rejects(
          manager.mutate(cmd("assign", { ...base, requestId: id(81) })),
        );
        const grants = (
          await manager.list(
            query("property", { propertyId: id(20), targetId: id(9) }),
          )
        ).members[0]!.grants;
        assert.equal(grants.length, 1);
        assert.equal(grants[0]?.propertyId, id(20));
        await manager.mutate(
          cmd("remove", {
            delegated: true,
            propertyId: id(20),
            grantId: id(80),
            requestId: id(82),
          }),
        );
        const attempts = await Promise.allSettled(
          [83, 84].map((n) =>
            manager.mutate(
              cmd("assign", {
                ...base,
                requestId: id(n),
                expectedVersion: 3,
                validFrom: new Date().toISOString(),
              }),
            ),
          ),
        );
        assert.equal(
          attempts.filter((a) => a.status === "fulfilled").length,
          1,
        );
      },
    );
    await t.test(
      "fresh read/delegation changes remove counts and assignment authority without stale claims",
      async () => {
        await db.exec(
          `RESET ROLE; DELETE FROM public.role_permissions WHERE company_id='${id(1)}' AND role_id='${id(12)}' AND permission_key='unit.read'; SET ROLE unitrally_runtime;`,
        );
        assert.equal(
          (
            await manager.overview(
              dashboardQuery.parse({ companyId: id(1), view: "property" }),
            )
          ).activeUnits,
          null,
        );
        assert.equal(
          (await manager.list(query("property", { propertyId: id(20) }))).roles
            .length,
          0,
        );
        await db.exec(
          `RESET ROLE; INSERT INTO public.role_permissions VALUES('${id(1)}','${id(12)}','unit.read'); SET ROLE unitrally_runtime;`,
        );
        const grant = (
          await manager.list(
            query("property", { propertyId: id(20), targetId: id(9) }),
          )
        ).members[0]!.grants.find((g) => g.state === "active")!;
        await db.exec(
          `RESET ROLE; UPDATE public.delegation_authorities SET revoked_at=now() WHERE id='${id(60)}'; SET ROLE unitrally_runtime;`,
        );
        await assert.rejects(
          manager.mutate(
            cmd("remove", {
              delegated: true,
              propertyId: id(20),
              grantId: grant.id,
              requestId: id(85),
            }),
          ),
        );
        await assert.rejects(
          manager.list(query("property", { propertyId: id(20) })),
        );
        await db.exec(
          `RESET ROLE; UPDATE public.delegation_authorities SET revoked_at=NULL WHERE id='${id(60)}'; SET ROLE unitrally_runtime;`,
        );
      },
    );
    await t.test(
      "invitation issue/resend/cancel preserve stored recipient/role and old capability cannot replay",
      async () => {
        await assert.rejects(
          admin.mutate(
            cmd("invite", {
              propertyId: id(20),
              roleId: id(13),
              recipient: "invitee@example.invalid",
              validFrom: new Date().toISOString(),
              validTo: null,
              expiresAt: new Date(Date.now() + 1800000).toISOString(),
            }),
          ),
          /delivery is not activated/,
        );
        const first = invitationCapability(),
          second = invitationCapability();
        const common = {
          companyId: id(1),
          delegated: false,
          propertyId: id(20),
          roleId: id(13),
          recipient: "invitee@example.invalid",
          validFrom: new Date().toISOString(),
          validTo: null,
          expiresAt: new Date(Date.now() + 1800000).toISOString(),
        };
        await rpc(adminPrincipal, "company.members.invite", {
          ...common,
          operation: "invite",
          requestId: id(90),
          capabilityDigest: first.digest,
        });
        await rpc(adminPrincipal, "company.members.invite", {
          ...common,
          operation: "resend",
          requestId: id(91),
          invitationId: id(90),
          capabilityDigest: second.digest,
        });
        const invited = await principal("invitee"),
          accept = (token: string) =>
            acceptInvitedMembership({
              ...connection,
              principal: invited,
              companyId: id(1),
              token,
            });
        await assert.rejects(accept(first.token));
        const accepted = await accept(second.token);
        assert.ok(accepted.membershipId);
        await assert.rejects(accept(second.token));
        const cancelled = invitationCapability();
        await rpc(adminPrincipal, "company.members.invite", {
          ...common,
          recipient: "target@example.invalid",
          operation: "invite",
          requestId: id(92),
          capabilityDigest: cancelled.digest,
        });
        await admin.mutate(
          cmd("cancel", {
            invitationId: id(92),
            propertyId: id(20),
            requestId: id(93),
          }),
        );
        await assert.rejects(
          acceptInvitedMembership({
            ...connection,
            principal: targetPrincipal,
            companyId: id(1),
            token: cancelled.token,
          }),
        );
        const expired = invitationCapability();
        await rpc(adminPrincipal, "company.members.invite", {
          ...common,
          recipient: "target@example.invalid",
          operation: "invite",
          requestId: id(94),
          capabilityDigest: expired.digest,
        });
        await db.exec(
          `RESET ROLE; UPDATE public.invitations SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id='${id(94)}'; SET ROLE unitrally_runtime;`,
        );
        await assert.rejects(
          acceptInvitedMembership({
            ...connection,
            principal: targetPrincipal,
            companyId: id(1),
            token: expired.token,
          }),
        );
        const states = (await admin.list(query("company"))).invitations.map(
          (i) => i.state,
        );
        assert.ok(states.includes("expired"));
        assert.ok(states.includes("accepted"));
        assert.ok(states.includes("superseded"));
        assert.ok(states.includes("cancelled"));
      },
    );
    await t.test(
      "invitation capability is encrypted in a transaction-bound outbox; staging failure rolls back intent and audit",
      async () => {
        const outboxKey = Buffer.alloc(32, 51),
          encrypted = createStaffPostgresRepository(
            connection,
            adminPrincipal,
            createEncryptedInvitationOutbox({
              companyId: id(1),
              keyId: "synthetic-v1",
              key: outboxKey,
            }),
          );
        const intent = cmd("invite", {
          requestId: id(95),
          propertyId: id(20),
          roleId: id(13),
          recipient: "synthetic.outbox@example.invalid",
          validFrom: new Date().toISOString(),
          validTo: null,
          expiresAt: new Date(Date.now() + 1800000).toISOString(),
        });
        await encrypted.mutate(intent);
        await db.exec("RESET ROLE");
        const row = (
          await db.query<{
            nonce: Uint8Array;
            ciphertext: Uint8Array;
            tag: Uint8Array;
            key_id: string;
          }>(
            "SELECT nonce,ciphertext,tag,key_id FROM unitrally_staff.invitation_outbox WHERE request_id=$1",
            [id(95)],
          )
        ).rows[0]!;
        const decipher = createDecipheriv(
          "aes-256-gcm",
          outboxKey,
          Buffer.from(row.nonce),
        );
        decipher.setAAD(
          Buffer.from(
            JSON.stringify([
              "unitrally-invitation-outbox-v1",
              id(1),
              id(95),
              row.key_id,
            ]),
          ),
        );
        decipher.setAuthTag(Buffer.from(row.tag));
        const payload = JSON.parse(
          Buffer.concat([
            decipher.update(Buffer.from(row.ciphertext)),
            decipher.final(),
          ]).toString("utf8"),
        ) as { version: number; capability: string };
        assert.equal(payload.version, 1);
        assert.match(payload.capability, /^[A-Za-z0-9_-]{43}$/);
        assert.equal(
          Buffer.from(row.ciphertext).includes(Buffer.from(payload.capability)),
          false,
        );
        await db.exec("SET ROLE unitrally_runtime");
        const broken = createStaffPostgresRepository(
          connection,
          adminPrincipal,
          {
            stage: async () => {
              throw new Error("Synthetic staging failure");
            },
          },
        );
        await assert.rejects(broken.mutate({ ...intent, requestId: id(96) }));
        await db.exec("RESET ROLE");
        assert.equal(
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::integer n FROM public.invitations WHERE id=$1",
              [id(96)],
            )
          ).rows[0]?.n,
          0,
        );
        await db.exec("SET ROLE unitrally_runtime");
        await assert.rejects(
          db.exec("SELECT * FROM unitrally_staff.invitation_outbox"),
        );
      },
    );
    await t.test(
      "suspension/revocation take effect on reused sessions; final admin and revoked-member recovery fail closed",
      async () => {
        await assert.rejects(
          admin.mutate(
            cmd("suspend", {
              membershipId: id(7),
              expectedVersion: 1,
              reason: "Synthetic",
            }),
          ),
        );
        await admin.mutate(
          cmd("suspend", {
            membershipId: id(9),
            expectedVersion: await version(),
            reason: "Synthetic",
          }),
        );
        await assert.rejects(
          target.overview(
            dashboardQuery.parse({ companyId: id(1), view: "property" }),
          ),
        );
        await admin.mutate(
          cmd("resume", {
            membershipId: id(9),
            expectedVersion: await version(),
            reason: "Synthetic",
          }),
        );
        assert.ok(
          (
            await target.overview(
              dashboardQuery.parse({ companyId: id(1), view: "property" }),
            )
          ).activeBuildings > 0,
        );
        await admin.mutate(
          cmd("revoke", {
            membershipId: id(8),
            expectedVersion: await version(id(8)),
            reason: "Synthetic",
          }),
        );
        await assert.rejects(
          manager.list(query("property", { propertyId: id(20) })),
        );
        await assert.rejects(
          admin.mutate(
            cmd("resume", {
              membershipId: id(8),
              expectedVersion: await version(id(8)),
              reason: "Synthetic",
            }),
          ),
        );
      },
    );
    await t.test(
      "audit insert failure rolls back membership/grant; raw runtime DML and private helper execution deny",
      async () => {
        const before = await version();
        await db.exec(
          "RESET ROLE; CREATE FUNCTION public.synthetic_staff_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$; CREATE TRIGGER synthetic_staff_audit_failure BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.synthetic_staff_audit_failure(); SET ROLE unitrally_runtime;",
        );
        await assert.rejects(
          admin.mutate(
            cmd("suspend", {
              membershipId: id(9),
              expectedVersion: before,
              reason: "Synthetic",
            }),
          ),
        );
        assert.equal(await version(), before);
        await assert.rejects(
          db.exec("UPDATE public.company_memberships SET suspended_at=NULL"),
        );
        await assert.rejects(
          db.exec(
            `SELECT unitrally_staff.may_assign('${id(1)}','${id(13)}','${id(20)}',false)`,
          ),
        );
        await assert.rejects(db.exec("SELECT * FROM public.audit_events"));
      },
    );
  } finally {
    await db.close();
  }
});
