import { roleProposals } from "../auth/role-proposals";
/** Operator-private statement preparation ONLY. No driver, RNG or execution.
 * Values include secrets: never serialize/log the result or pass them on CLI args.
 * Future operator must authorize exact scope, lock, verify installed baseline,
 * wrap ALL statements in one transaction and compare role memberships afterward. */
export function prepareDevelopmentBootstrap(
  input: {
    contextKey: Buffer;
    expiresAt: Date;
    operatorPasswordHash: string;
    verifiers: Record<"runtime" | "auth" | "mail", string>;
  },
  now = Date.now(),
) {
  if (
    input.contextKey.length !== 32 ||
    input.contextKey.every((b) => b === 0) ||
    !Number.isFinite(input.expiresAt.getTime()) ||
    input.expiresAt.getTime() <= now + 300000 ||
    input.expiresAt.getTime() > now + 86400000 ||
    !/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(input.operatorPasswordHash)
  )
    throw new Error("Invalid private development bootstrap input");
  for (const value of Object.values(input.verifiers)) {
    const match =
      /^SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/]+=*)\$([A-Za-z0-9+/]+=*):([A-Za-z0-9+/]+=*)$/.exec(
        value,
      );
    if (
      !match ||
      Number(match[1]) < 4096 ||
      Number(match[1]) > 100000 ||
      Buffer.from(match[2]!, "base64").length < 16 ||
      Buffer.from(match[3]!, "base64").length !== 32 ||
      Buffer.from(match[4]!, "base64").length !== 32
    )
      throw new Error("Invalid private development credential verifier");
  }
  if (new Set(Object.values(input.verifiers)).size !== 3)
    throw new Error("Independent service credentials required");
  const statements: { sql: string; values?: unknown[] }[] = [];
  for (const [name, role] of [
    ["runtime", "unitrally_runtime"],
    ["auth", "unitrally_auth_runtime"],
    ["mail", "unitrally_mail_runtime"],
  ] as const) {
    statements.push({
      sql: "SELECT set_config('unitrally.private_verifier',$1,true)",
      values: [input.verifiers[name]],
    });
    statements.push({
      sql: `DO $private$ BEGIN EXECUTE format('ALTER ROLE ${role} PASSWORD %L',current_setting('unitrally.private_verifier')); END $private$;`,
    });
    statements.push({
      sql: "SELECT set_config('unitrally.private_verifier','',true)",
    });
  }
  statements.push(
    {
      sql: "SELECT set_config('unitrally.saved_membership',coalesce((SELECT json_build_object('admin',admin_option,'inherit',inherit_option,'set',set_option)::text FROM pg_auth_members WHERE roleid='unitrally_policy_owner'::regrole AND member='neondb_owner'::regrole AND grantor=current_user::regrole),'null'),true)",
    },
    {
      sql: "GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE",
    },
    { sql: "SET LOCAL ROLE unitrally_policy_owner" },
    {
      sql: "DO $empty$ BEGIN IF EXISTS(SELECT 1 FROM unitrally_security.context_keys) THEN RAISE EXCEPTION 'Existing signing keys require reconciliation'; END IF; END $empty$",
    },
    // FORCE RLS remains on. Its SELECT-only owner policy cannot authorize key INSERT.
    {
      sql: "CREATE POLICY milestone_f_key_insert ON unitrally_security.context_keys FOR INSERT TO unitrally_policy_owner WITH CHECK(key_id='development-f-v1' AND max_lifetime_seconds=30 AND valid_to<=clock_timestamp()+interval '24 hours')",
    },
    {
      sql: "INSERT INTO unitrally_security.context_keys(key_id,secret,valid_from,valid_to,max_lifetime_seconds) VALUES('development-f-v1',$1,clock_timestamp(),$2,30)",
      values: [Buffer.from(input.contextKey), input.expiresAt],
    },
    {
      sql: "DROP POLICY milestone_f_key_insert ON unitrally_security.context_keys",
    },
    { sql: "SET LOCAL ROLE neondb_owner" },
    {
      sql: "DO $restore$ DECLARE saved jsonb:=current_setting('unitrally.saved_membership')::jsonb; BEGIN IF saved='null'::jsonb THEN REVOKE unitrally_policy_owner FROM neondb_owner; ELSE EXECUTE format('GRANT unitrally_policy_owner TO neondb_owner WITH INHERIT %s, SET %s',saved->>'inherit',saved->>'set'); END IF; END $restore$",
    },
    // One explicitly approved synthetic bootstrap identity, never a public signup path.
    {
      sql: "INSERT INTO unitrally_auth.\"user\"(id,name,email,email_verified) VALUES('70000000-0000-4000-8000-000000000001','Synthetic development operator','development.operator@example.invalid',true)",
    },
    {
      sql: "INSERT INTO unitrally_auth.account(id,account_id,provider_id,user_id,password) VALUES('70000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000001','credential','70000000-0000-4000-8000-000000000001',$1)",
      values: [input.operatorPasswordHash],
    },
    {
      sql: "SELECT set_config('unitrally.saved_membership',coalesce((SELECT json_build_object('admin',admin_option,'inherit',inherit_option,'set',set_option)::text FROM pg_auth_members WHERE roleid='unitrally_onboarding_owner'::regrole AND member='neondb_owner'::regrole AND grantor=current_user::regrole),'null'),true)",
    },
    {
      sql: "GRANT unitrally_onboarding_owner TO neondb_owner WITH INHERIT FALSE, SET TRUE",
    },
    { sql: "SET LOCAL ROLE unitrally_onboarding_owner" },
    {
      sql: "INSERT INTO unitrally_onboarding.recipes(id,approval_ref,permissions,valid_until) VALUES('70000000-0000-4000-8000-000000000003','MILESTONE_F_SYNTHETIC_ONLY',$1,$2)",
      values: [
        [
          ...roleProposals.companyAdministrator.permissions,
          ...roleProposals.buildingSetupOperator.permissions,
        ],
        new Date(Math.min(input.expiresAt.getTime(), now + 3600000)),
      ],
    },
    {
      sql: "INSERT INTO unitrally_onboarding.operators(subject,recipe_id,approval_ref,can_recover,valid_until) VALUES('70000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000003','MILESTONE_F_SYNTHETIC_ONLY',false,$1)",
      values: [new Date(Math.min(input.expiresAt.getTime(), now + 3600000))],
    },
    { sql: "SET LOCAL ROLE neondb_owner" },
    {
      sql: "DO $restore$ DECLARE saved jsonb:=current_setting('unitrally.saved_membership')::jsonb; BEGIN IF saved='null'::jsonb THEN REVOKE unitrally_onboarding_owner FROM neondb_owner; ELSE EXECUTE format('GRANT unitrally_onboarding_owner TO neondb_owner WITH INHERIT %s, SET %s',saved->>'inherit',saved->>'set'); END IF; END $restore$",
    },
  );
  return statements; // No BEGIN/COMMIT or executable CLI; future guarded operator owns boundary.
}
