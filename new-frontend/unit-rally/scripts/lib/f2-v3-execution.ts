import { readFileSync } from "node:fs";
import { z } from "zod";
import { checkF2V3 } from "../check-f2-v3";
import { fApproval, inspectF } from "./milestone-f-execution";
import { prepareDevelopmentBootstrap } from "../../src/server/development/bootstrap-plan";
import { tableNames, type QueryClient } from "./phase1-migration-package";
import {
  F2DiagnosticError,
  sanitizeFailure,
  type Stage,
} from "./f2-v3-diagnostics";

export const v3Approval = fApproval
  .extend({
    executorSha256: z.string().regex(/^[a-f0-9]{64}$/),
    executorRevision: z.literal(3),
  })
  .strict();
type PrivateInput = Parameters<typeof prepareDevelopmentBootstrap>[0];

/** Canonical deparser visibility, BEFORE the first fingerprint in EVERY read-only
 * reconciliation. SET LOCAL is cleared by the existing reconciliation ROLLBACK. */
export async function reconcileF3(
  c: QueryClient,
  approval?: z.infer<typeof v3Approval>,
) {
  checkF2V3();
  const originalApproval = approval
    ? fApproval.parse({
        ...Object.fromEntries(
          Object.entries(approval).filter(
            ([k]) => k !== "executorSha256" && k !== "executorRevision",
          ),
        ),
      })
    : undefined;
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  let failed = false;
  try {
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    return await inspectF(c, originalApproval);
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await c.query("ROLLBACK");
    } catch (error) {
      if (!failed) throw error;
    } // Cleanup must not replace the original failure.
  }
}

export async function executeF3(
  c: QueryClient,
  rawApproval: unknown,
  input: PrivateInput,
) {
  let stage: Stage = "approval",
    statement: number | undefined,
    started = false,
    committing = false;
  try {
    const a = v3Approval.parse(rawApproval),
      pkg = checkF2V3(),
      now = Date.now();
    if (
      a.executorSha256 !== pkg.executorSha256 ||
      a.packageSha256 !== pkg.packageSha256 ||
      a.accessSqlSha256 !== pkg.accessSqlSha256 ||
      Date.parse(a.approvedAt) > now ||
      Date.parse(a.approvedAt) < now - 86400000 ||
      Date.parse(a.expiresAt) !== input.expiresAt.getTime() ||
      Date.parse(a.expiresAt) <= now + 300000 ||
      Date.parse(a.expiresAt) > now + 3600000
    )
      throw Error("Invalid approval or lease");
    const statements = prepareDevelopmentBootstrap(input);
    stage = "preflight-reconcile";
    if ((await reconcileF3(c, a)).status !== "MATCHING_NOLOGIN_INSTALLATION")
      throw Error("PARTIAL_OR_DIFFERENT_INSTALLATION");
    stage = "begin";
    started = true;
    await c.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    stage = "transaction-settings";
    await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
    await c.query("SET LOCAL lock_timeout='5s'");
    await c.query("SET LOCAL statement_timeout='30s'");
    stage = "advisory-lock";
    const lock = (
      await c.query("SELECT pg_try_advisory_xact_lock(184721,6) AS locked")
    ).rows;
    if (lock.length !== 1 || lock[0]?.locked !== true)
      throw Error("Another development activation operator");
    stage = "table-locks";
    await c.query(
      "LOCK TABLE " +
        [
          ...tableNames,
          "unitrally_security.context_keys",
          "unitrally_onboarding.recipes",
          "unitrally_onboarding.operators",
          "drizzle.security_activation_batches",
        ]
          .map((n) =>
            n
              .split(".")
              .map((p) => '"' + p + '"')
              .join("."),
          )
          .join(",") +
        " IN ACCESS EXCLUSIVE MODE",
    );
    stage = "locked-baseline";
    await inspectF(
      c,
      fApproval.parse(
        Object.fromEntries(
          Object.entries(a).filter(
            ([k]) => k !== "executorSha256" && k !== "executorRevision",
          ),
        ),
      ),
    );
    stage = "approval-context";
    await c.query(
      "SELECT set_config('unitrally.milestone_f_approval','F2_V2_RETAIN_TEMP_EXACT_APPROVAL',true),set_config('unitrally.development_until',$1,true),set_config('unitrally.milestone_f_package_sha256',$2,true)",
      [a.expiresAt, pkg.packageSha256],
    );
    stage = "access-sql";
    const sql = readFileSync(
      new URL(
        "../../docs/02-management/security/milestone-f2-v2-development-access-candidate.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const begin = sql.indexOf("BEGIN;"),
      end = sql.lastIndexOf("COMMIT;");
    if (
      begin < 0 ||
      end <= begin ||
      sql
        .slice(end + 7)
        .split("\n")
        .some((l) => l.trim() && !l.trim().startsWith("--"))
    )
      throw Error("Invalid candidate boundary");
    await c.query(sql.slice(begin + 6, end));
    stage = "bootstrap";
    for (const [i, s] of statements.entries()) {
      statement = i + 1;
      await c.query(s.sql, s.values);
    }
    statement = undefined;
    stage = "precommit-postconditions";
    await inspectF(
      c,
      fApproval.parse(
        Object.fromEntries(
          Object.entries(a).filter(
            ([k]) => k !== "executorSha256" && k !== "executorRevision",
          ),
        ),
      ),
    );
    stage = "commit";
    committing = true;
    await c.query("COMMIT");
    return {
      status: "COMMITTED",
      packageSha256: pkg.packageSha256,
      executorSha256: pkg.executorSha256,
    };
  } catch (error) {
    // Sanitize immediately, retain no raw cause/error/SQL/parameters on the thrown object.
    const diagnostic = sanitizeFailure(error, stage, statement);
    let rolled = false;
    if (started)
      try {
        await c.query("ROLLBACK");
        rolled = true;
      } catch {
        /* Independent new read-only transport required. */
      }
    throw new F2DiagnosticError(
      committing || (started && !rolled)
        ? "UNKNOWN"
        : started
          ? "ROLLED_BACK"
          : "NOT_STARTED",
      diagnostic,
    );
  }
}
