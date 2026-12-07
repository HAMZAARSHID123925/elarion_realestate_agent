/** Local synthetic rehearsal only. Does not load environment files or Neon URLs. */
import assert from "node:assert/strict";
import { Client } from "pg";
import { compilePhase1Activation } from "./phase1-activation-plan";
import {
  independentBackends,
  localDisposableOptions,
} from "../tests/support/multi-session";
import {
  fixtureId as id,
  installNativeFixture,
} from "../tests/support/native-security-fixture";
import { resolvePrincipal } from "../src/server/auth/session-contract";
import {
  signContext,
  type DatabasePurpose,
} from "../src/server/auth/identity-context";
import { invitationCapability } from "../src/server/auth/invitations";

export const scenarios = [
  "invitation consumption replay",
  "overlapping scoped grants",
  "revoke-before-waiting-write",
  "normalized duplicate units",
  "atomic audit rollback",
  "reused backend and cross-backend identity isolation",
] as const;
async function main() {
  const { plan } = compilePhase1Activation(); // Validate frozen sources before connecting.
  if (process.argv[2] === "--check" && process.argv.length === 3) {
    console.log(
      JSON.stringify({
        bundleHash: plan.bundleHash,
        scenarios,
        databaseWrites: false,
      }),
    );
    return;
  }
  if (process.argv[2] !== "--run" || process.argv.length !== 3)
    throw new Error();
  const options = localDisposableOptions(
    process.env.UNITRALLY_NATIVE_TEST_URL ?? "",
    process.env.UNITRALLY_NATIVE_TEST_CONFIRMATION,
  );
  const operator = new Client(options),
    a = new Client(options),
    b = new Client(options);
  try {
    await Promise.all([operator.connect(), a.connect(), b.connect()]);
    await independentBackends(a, b);
    // Dedicated CLUSTER required: roles are cluster-global. Existing state stops, never resets.
    const state = (
      await operator.query(`SELECT current_database() db,current_setting('server_version_num')::int version,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) super,
      (SELECT count(*)::int FROM pg_roles WHERE rolname='neondb_owner' OR rolname LIKE 'unitrally_%') roles,
      (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%') objects,
      (SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('pg_catalog','information_schema','public') AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%') schemas`)
    ).rows[0];
    assert.ok(
      state &&
        state.db === "unitrally_native_test" &&
        state.version >= 180000 &&
        state.version < 190000 &&
        state.super === true &&
        state.roles === 0 &&
        state.objects === 0 &&
        state.schemas === 0,
    );
    const key = await installNativeFixture({
      query: (s, v) => operator.query(s, v),
      exec: (s) => operator.query(s),
    });
    await Promise.all([
      a.query("SET ROLE unitrally_runtime"),
      b.query("SET ROLE unitrally_runtime"),
    ]);
    const context = {
      keyId: "test",
      key,
      lifetimeSeconds: 30,
      database: "unitrally_native_test",
    };
    async function bind(c: Client, subject: string, purpose: DatabasePurpose) {
      const principal = await resolvePrincipal(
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
      await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await c.query(
        "SET LOCAL search_path=pg_catalog,pg_temp; SET LOCAL statement_timeout='10s'; SET LOCAL lock_timeout='5s'",
      );
      const binding = (
        await c.query(
          "SELECT pg_backend_pid() pid,pg_current_xact_id()::text xid",
        )
      ).rows[0];
      const signed = signContext(
        principal,
        { companyId: id(1), permission: purpose },
        binding,
        context,
      );
      await c.query(
        "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
        [signed.payload, signed.mac],
      );
      return signed;
    }
    async function rpc(
      c: Client,
      subject: string,
      purpose: DatabasePurpose,
      kind: "staff" | "unit",
      command: object,
      ready?: () => Promise<void>,
    ) {
      await bind(c, subject, purpose);
      try {
        await ready?.();
        const sql =
          kind === "staff"
            ? "SELECT unitrally_staff.mutate($1::jsonb) result"
            : "SELECT unitrally_buildings.mutate($1::jsonb) result";
        const r = await c.query(sql, [JSON.stringify(command)]);
        await c.query("COMMIT");
        return r.rows[0].result;
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      }
    }
    function rendezvous() {
      let count = 0;
      let release!: () => void;
      let both: Promise<void> | undefined;
      return async () => {
        both ??= new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error("Backend rendezvous failed")),
            3000,
          );
          timer.unref();
          release = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        if (++count === 2) release();
        await both;
      };
    }
    function oneWinner(
      results: PromiseSettledResult<unknown>[],
      codes: string[],
    ) {
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(results.filter((r) => r.status === "rejected").length, 1);
      for (const r of results)
        if (r.status === "rejected") assert.ok(codes.includes(r.reason?.code));
    }
    const common = { companyId: id(1), propertyId: id(20) };
    const capability = invitationCapability();
    await rpc(a, "admin", "company.members.invite", "staff", {
      ...common,
      operation: "invite",
      requestId: id(100),
      roleId: id(13),
      recipient: "invitee@example.invalid",
      validFrom: new Date().toISOString(),
      validTo: null,
      expiresAt: new Date(Date.now() + 1800000).toISOString(),
      capabilityDigest: capability.digest,
    });
    const invitationReady = rendezvous();
    async function accept(c: Client) {
      await bind(c, "invitee", "invitation.accept");
      try {
        await invitationReady();
        await c.query("SELECT unitrally_security.accept_invitation($1)", [
          capability.token,
        ]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw e;
      }
    }
    oneWinner(await Promise.allSettled([accept(a), accept(b)]), ["42501"]);
    const grant = {
      ...common,
      operation: "assign",
      delegated: true,
      membershipId: id(9),
      expectedVersion: 1,
      roleId: id(13),
      validFrom: new Date().toISOString(),
      validTo: null,
    };
    const grantReady = rendezvous();
    oneWinner(
      await Promise.allSettled([
        rpc(
          a,
          "manager",
          "property.access.delegate",
          "staff",
          {
            ...grant,
            requestId: id(101),
          },
          grantReady,
        ),
        rpc(
          b,
          "manager",
          "property.access.delegate",
          "staff",
          {
            ...grant,
            requestId: id(102),
          },
          grantReady,
        ),
      ]),
      ["P0002", "23505", "23P01"],
    );
    const unit = (n: number, name: string) => ({
      ...common,
      kind: "unit",
      id: id(n),
      operation: "create",
      expectedVersion: 0,
      fields: { name, floorId: id(30) },
    });
    const unitReady = rendezvous();
    oneWinner(
      await Promise.allSettled([
        rpc(a, "admin", "unit.create", "unit", unit(103, "Race-01"), unitReady),
        rpc(
          b,
          "admin",
          "unit.create",
          "unit",
          unit(104, "\u00a0race-01\t"),
          unitReady,
        ),
      ]),
      ["23505"],
    );
    assert.equal(
      (
        await operator.query(
          "SELECT count(*)::int n FROM public.units WHERE id=ANY($1::uuid[])",
          [[id(103), id(104)]],
        )
      ).rows[0].n,
      1,
    );
    // Observe an actual lock wait, commit revocation, then ensure the waiter rechecks.
    await operator.query(
      "INSERT INTO public.role_permissions VALUES($1,$2,'unit.create')",
      [id(1), id(12)],
    );
    const pid = (await b.query("SELECT pg_backend_pid() pid")).rows[0].pid;
    await operator.query(
      "BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('" +
        id(1) +
        "',72461))",
    );
    await operator.query(
      "UPDATE public.membership_roles SET revoked_at=clock_timestamp() WHERE id=$1",
      [id(51)],
    );
    const pending = rpc(
      b,
      "manager",
      "unit.create",
      "unit",
      unit(105, "Revoked"),
    );
    const settled = pending.then(
      () => false,
      (error: unknown) => (error as { code?: string }).code === "42501",
    ); // Attach rejection handler immediately.
    let waiting = false;
    for (let n = 0; n < 100; n++) {
      waiting = (
        await operator.query(
          "SELECT cardinality(pg_blocking_pids($1))>0 blocked",
          [pid],
        )
      ).rows[0].blocked;
      if (waiting) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(waiting, true);
    await operator.query("COMMIT");
    assert.equal(await settled, true);
    assert.equal(
      (
        await operator.query(
          "SELECT count(*)::int n FROM public.units WHERE id=$1",
          [id(105)],
        )
      ).rows[0].n,
      0,
    );
    // Local synthetic fault only; audit denial must roll back the concurrent mutation.
    const before = (
      await operator.query("SELECT count(*)::int n FROM public.audit_events")
    ).rows[0].n;
    await operator.query(
      "CREATE FUNCTION public.synthetic_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit denial'; END $$; CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.synthetic_audit_failure()",
    );
    const auditReady = rendezvous();
    const failed = await Promise.allSettled([
      rpc(a, "admin", "unit.create", "unit", unit(106, "AuditA"), auditReady),
      rpc(b, "admin", "unit.create", "unit", unit(107, "AuditB"), auditReady),
    ]);
    assert.ok(
      failed.every(
        (r) => r.status === "rejected" && r.reason?.code === "P0001",
      ),
    );
    assert.equal(
      (await operator.query("SELECT count(*)::int n FROM public.audit_events"))
        .rows[0].n,
      before,
    );
    assert.equal(
      (
        await operator.query(
          "SELECT count(*)::int n FROM public.units WHERE id=ANY($1::uuid[])",
          [[id(106), id(107)]],
        )
      ).rows[0].n,
      0,
    );
    const signed = await bind(a, "admin", "property.read");
    const authorization =
      "SELECT unitrally_security.authorize('" +
      id(1) +
      "','" +
      id(20) +
      "','property.read') allowed";
    assert.equal((await a.query(authorization)).rows[0].allowed, true);
    await b.query("BEGIN");
    await b.query(
      "SELECT set_config('unitrally.context',$1,true),set_config('unitrally.mac',$2,true)",
      [signed.payload, signed.mac],
    );
    assert.equal((await b.query(authorization)).rows[0].allowed, false);
    await b.query("ROLLBACK");
    await a.query("COMMIT");
    for (const c of [a, b]) {
      await c.query("BEGIN");
      assert.equal((await c.query(authorization)).rows[0].allowed, false);
      await c.query("COMMIT");
    }
    console.log(
      JSON.stringify({
        status: "PASS",
        scenarios,
        scope:
          "local actual SQL with SET ROLE; not restricted LOGIN or provider verification",
        fixture: "retained; no automatic reset or retry",
      }),
    );
  } finally {
    await Promise.allSettled([
      operator.query("ROLLBACK"),
      a.query("ROLLBACK"),
      b.query("ROLLBACK"),
    ]);
    await Promise.allSettled([operator.end(), a.end(), b.end()]);
  }
}
main().catch(() => {
  console.error(
    "NOT PASS: local rehearsal unavailable or failed; details suppressed. Retain target for inspection; no retry/reset. No Neon connection attempted.",
  );
  process.exitCode = 1;
});
