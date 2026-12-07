import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { invitationCapability } from "../../src/server/auth/invitations";
import { resolvePrincipal } from "../../src/server/auth/session-contract";
import { acceptInvitedMembership } from "../../src/server/auth/accept-membership";
import {
  issueCompanyInvitation,
  revokePropertyGrant,
  revokeCompanyInvitation,
} from "../../src/server/auth/company-operations";
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
test("offline invitation acceptance rechecks stored inviter and commits membership/grant/audit exactly once", async () => {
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
    ]) {
      let sql = readFileSync(
        new URL("../../docs/02-management/security/" + file, import.meta.url),
        "utf8",
      );
      sql = sql
        .replace(/DO \$gate\$[\s\S]*?END \$gate\$;/, "")
        .replace("ON DATABASE neondb TO", "ON DATABASE postgres TO");
      await db.exec(sql);
    }
    await db.exec("RESET ROLE");
    const key = Buffer.alloc(32, 9),
      capability = invitationCapability();
    await db.query(
      "INSERT INTO unitrally_security.context_keys VALUES ('offline',$1,now()-interval '1 hour',now()+interval '1 hour',60)",
      [key],
    );
    await db.exec(`INSERT INTO unitrally_auth."user"(id,name,email,email_verified) VALUES ('admin','Synthetic admin','admin@example.invalid',true),('target','Synthetic target','target@example.invalid',true);
     INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ('target-session','target','synthetic-token',now()+interval '1 hour');`);
    await db.exec(
      "INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ('admin-session','admin','synthetic-admin-token',now()+interval '1 hour')",
    );
    await db.query(
      "INSERT INTO public.profiles(id,auth_issuer,auth_subject,display_name) VALUES ($1,'unitrally:better-auth','admin','Synthetic admin')",
      [id(4)],
    );
    await db.query(
      "INSERT INTO public.companies(id,name) VALUES ($1,'Synthetic company')",
      [id(1)],
    );
    await db.query(
      "INSERT INTO public.properties(id,company_id,name) VALUES ($1,$2,'Synthetic building')",
      [id(2), id(1)],
    );
    await db.query(
      "INSERT INTO public.company_memberships(id,company_id,user_id,valid_from) VALUES ($1,$2,$3,now()-interval '1 hour')",
      [id(5), id(1), id(4)],
    );
    await db.query(
      "INSERT INTO public.roles(id,company_id,name) VALUES ($1,$3,'Explicit synthetic admin'),($2,$3,'Explicit synthetic reader')",
      [id(6), id(7), id(1)],
    );
    await db.exec(
      "INSERT INTO public.permissions VALUES ('company.members.invite',1,'Synthetic'),('property.access.manage',1,'Synthetic'),('property.read',1,'Synthetic')",
    );
    await db.query(
      "INSERT INTO public.role_permissions VALUES ($1,$2,'company.members.invite'),($1,$2,'property.access.manage'),($1,$3,'property.read')",
      [id(1), id(6), id(7)],
    );
    await db.query(
      "INSERT INTO public.membership_roles(company_id,membership_id,role_id,scope_type,granted_by,valid_from) VALUES ($1,$2,$3,'company',$4,now()-interval '1 hour')",
      [id(1), id(5), id(6), id(4)],
    );
    await db.query(
      "INSERT INTO public.invitations(id,company_id,inviter_membership_id,recipient_email,token_digest,dedupe_key,expires_at) VALUES ($1,$2,$3,'target@example.invalid',$4,'synthetic-invite',now()+interval '1 hour')",
      [id(8), id(1), id(5), capability.digest],
    );
    await db.query(
      "INSERT INTO public.invitation_grants(company_id,invitation_id,role_id,scope_type,property_id,grant_valid_from,grant_valid_to) VALUES ($1,$2,$3,'property',$4,now(),now()+interval '1 hour')",
      [id(1), id(8), id(7), id(2)],
    );
    const principal = await resolvePrincipal(
      async () => ({
        user: {
          id: "target",
          email: "target@example.invalid",
          emailVerified: true,
        },
        session: {
          id: "target-session",
          userId: "target",
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
      new Headers(),
    );
    const input = {
      principal,
      companyId: id(1),
      token: capability.token,
      context: {
        keyId: "offline",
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
    // Force audit failure to prove the ACTUAL SQL mutation rolls back entirely.
    await db.exec("SET ROLE unitrally_access_owner");
    await db.exec(
      "RESET ROLE; REVOKE INSERT ON public.audit_events FROM unitrally_access_owner; SET ROLE unitrally_runtime",
    );
    await assert.rejects(acceptInvitedMembership(input));
    await db.exec("RESET ROLE");
    assert.equal(
      (await db.query("SELECT * FROM public.company_memberships")).rows.length,
      1,
    );
    assert.equal(
      (await db.query("SELECT * FROM public.audit_events")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query<{ consumed_at: unknown }>(
          "SELECT consumed_at FROM public.invitations",
        )
      ).rows[0]?.consumed_at,
      null,
    );
    await db.exec(
      "GRANT INSERT ON public.audit_events TO unitrally_access_owner; SET ROLE unitrally_runtime",
    );
    // Fresh DB recipient/session state overrides a previously verified server principal.
    await db.exec(
      "RESET ROLE; UPDATE unitrally_auth.\"user\" SET email='wrong@example.invalid' WHERE id='target'; SET ROLE unitrally_runtime",
    );
    await assert.rejects(acceptInvitedMembership(input));
    await db.exec(
      "RESET ROLE; UPDATE unitrally_auth.\"user\" SET email='target@example.invalid' WHERE id='target'; DELETE FROM unitrally_auth.session WHERE id='target-session'; SET ROLE unitrally_runtime",
    );
    await assert.rejects(acceptInvitedMembership(input));
    await db.exec(
      "RESET ROLE; INSERT INTO unitrally_auth.session(id,user_id,token,expires_at) VALUES ('target-session','target','synthetic-token',now()+interval '1 hour')",
    );
    // Convert this explicit fixture inviter to a property-delegated manager.
    await db.query("DELETE FROM public.role_permissions WHERE role_id=$1", [
      id(6),
    ]);
    await db.exec(
      "INSERT INTO public.permissions VALUES ('property.access.delegate',1,'Synthetic'),('company.roles.manage',1,'Synthetic')",
    );
    await db.query(
      "INSERT INTO public.role_permissions VALUES ($1,$2,'property.read'),($1,$2,'property.access.delegate')",
      [id(1), id(6)],
    );
    await db.query(
      "UPDATE public.membership_roles SET scope_type='property',property_id=$1 WHERE membership_id=$2",
      [id(2), id(5)],
    );
    await db.query(
      "INSERT INTO public.delegation_authorities(id,company_id,membership_id,property_id,granted_by,valid_from,valid_to) VALUES ($1,$2,$3,$4,$5,now()-interval '1 hour',now()+interval '1 hour')",
      [id(9), id(1), id(5), id(2), id(4)],
    );
    await db.query(
      "INSERT INTO public.delegation_allowed_roles VALUES ($1,$2,$3)",
      [id(1), id(9), id(7)],
    );
    await db.exec("SET ROLE unitrally_runtime");
    await assert.rejects(acceptInvitedMembership(input)); // Missing permission ceiling.
    await db.exec("RESET ROLE");
    await db.query(
      "INSERT INTO public.delegation_allowed_permissions VALUES ($1,$2,'property.read')",
      [id(1), id(9)],
    );
    await db.query(
      "INSERT INTO public.role_permissions VALUES ($1,$2,'company.roles.manage')",
      [id(1), id(7)],
    );
    await db.exec("SET ROLE unitrally_runtime");
    await assert.rejects(acceptInvitedMembership(input)); // Target role was broadened after invite.
    await db.exec("RESET ROLE");
    await db.query(
      "DELETE FROM public.role_permissions WHERE role_id=$1 AND permission_key='company.roles.manage'",
      [id(7)],
    );
    await db.query(
      "UPDATE public.company_memberships SET revoked_at=now() WHERE id=$1",
      [id(5)],
    );
    await db.exec("SET ROLE unitrally_runtime");
    await assert.rejects(acceptInvitedMembership(input));
    await db.exec("RESET ROLE");
    await db.query(
      "UPDATE public.company_memberships SET revoked_at=NULL WHERE id=$1",
      [id(5)],
    );
    await db.exec("SET ROLE unitrally_runtime");
    const accepted = await acceptInvitedMembership(input);
    assert.ok(accepted.membershipId);
    await assert.rejects(acceptInvitedMembership(input));
    const manager = await resolvePrincipal(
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
    const newCapability = invitationCapability();
    const intended = {
      companyId: id(1),
      requestId: id(10),
      email: "synthetic-next@example.invalid",
      capabilityDigest: newCapability.digest,
      roleId: id(7),
      propertyId: id(2),
      validFrom: new Date(),
      validTo: new Date(Date.now() + 3600000),
      expiresAt: new Date(Date.now() + 3600000),
      delegated: true,
    };
    await assert.rejects(
      issueCompanyInvitation(input, manager, { ...intended, propertyId: null }),
    );
    await assert.rejects(
      issueCompanyInvitation(input, manager, {
        ...intended,
        propertyId: id(99),
      }),
    );
    await assert.rejects(
      issueCompanyInvitation(input, manager, {
        ...intended,
        email: "admin@example.invalid",
      }),
    );
    assert.equal(
      await issueCompanyInvitation(input, manager, intended),
      id(10),
    );
    await db.exec("RESET ROLE");
    const grants = (
      await db.query<{ id: string; membership_id: string }>(
        "SELECT id,membership_id FROM public.membership_roles",
      )
    ).rows;
    const managerGrant = grants.find((g) => g.membership_id === id(5))!.id;
    const targetGrant = grants.find(
      (g) => g.membership_id === accepted.membershipId,
    )!.id;
    await db.exec("SET ROLE unitrally_runtime");
    await assert.rejects(
      revokePropertyGrant(input, manager, id(1), managerGrant, true),
    );
    await revokePropertyGrant(input, manager, id(1), targetGrant, true);
    await revokeCompanyInvitation(input, manager, id(1), id(10), true);
    await db.exec("RESET ROLE");
    assert.equal(
      (await db.query("SELECT * FROM public.company_memberships")).rows.length,
      2,
    );
    assert.equal(
      (await db.query("SELECT * FROM public.audit_events")).rows.length,
      4,
    );
    assert.equal(
      (await db.query("SELECT * FROM public.membership_roles")).rows.length,
      2,
    );
  } finally {
    await db.close();
  }
});
