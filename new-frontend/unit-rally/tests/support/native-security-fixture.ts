/** Synthetic fixture copied from the existing staff SQL tests. LOCAL rehearsal only.
 * Caller must prove empty disposable loopback PostgreSQL before calling. */
import { readFileSync } from "node:fs";
import { loadPackage } from "../../scripts/lib/phase1-migration-package";
import { permissionKeys } from "../../src/server/auth/permission-contract";
import type { QueryClient } from "../../scripts/lib/phase1-migration-package";
export const fixtureId = (n: number) =>
  `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export async function installNativeSecurity(
  db: QueryClient & { exec(sql: string): Promise<unknown> },
) {
  await db.exec(
    "CREATE ROLE unitrally_runtime NOLOGIN NOINHERIT NOBYPASSRLS; CREATE ROLE neondb_owner NOSUPERUSER CREATEROLE BYPASSRLS; GRANT CREATE ON DATABASE unitrally_native_test TO neondb_owner; GRANT USAGE,CREATE ON SCHEMA public TO neondb_owner; SET ROLE neondb_owner;",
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
        .replace(
          "ON DATABASE neondb TO",
          "ON DATABASE unitrally_native_test TO",
        ),
    );
  }
  await db.exec("RESET ROLE");
}
export async function installNativeFixture(
  db: QueryClient & { exec(sql: string): Promise<unknown> },
) {
  await installNativeSecurity(db);
  const id = fixtureId;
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

  return key;
}
