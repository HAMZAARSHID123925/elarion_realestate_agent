import { SecurityExecutionError } from "./milestone-a-execution";
import { tableNames, loadPackage } from "./phase1-migration-package";
import { readFileSync } from "node:fs";

export type Outcome = "NOT_STARTED" | "ROLLED_BACK" | "UNKNOWN";
export type Stage =
  | "configuration"
  | "connection"
  | "approval"
  | "preflight-reconcile"
  | "begin"
  | "transaction-settings"
  | "advisory-lock"
  | "table-locks"
  | "locked-baseline"
  | "approval-context"
  | "access-sql"
  | "bootstrap"
  | "precommit-postconditions"
  | "commit"
  | "reconciliation";

const safeAssertions = new Set([
  "Target mismatch",
  "Role inventory mismatch",
  "Unsafe role",
  "Role lease mismatch",
  "Migration history drift",
  "PARTIAL_OR_DIFFERENT_INSTALLATION",
  "No baseline evidence",
  "Security baseline drift",
  "Unexpected bootstrap state",
  "Existing application data",
  "Approved lease needed to reconcile F state",
  "Unexpected bootstrap records; acceptance state needs separate reconciliation",
  "Bootstrap postcondition mismatch",
  "Missing or ambiguous evidence",
  "Security postconditions mismatch",
  "Invalid approval or lease",
  "Another development activation operator",
  "Invalid candidate boundary",
]);
// Exact fixed guard strings from the hash-pinned candidate; never interpolate DB text.
for (const match of readFileSync(
  new URL(
    "../../docs/02-management/security/milestone-f2-v2-development-access-candidate.sql",
    import.meta.url,
  ),
  "utf8",
).matchAll(/RAISE EXCEPTION '([^']+)'/g))
  safeAssertions.add(match[1]!);
const messages: Record<string, string> = {
  "42501": "Insufficient database privilege or row-security denial",
  "42601": "SQL syntax error",
  "42883": "Required function is unavailable",
  "42P01": "Required relation is unavailable",
  "42704": "Required object is unavailable",
  "23505": "Unique constraint violation",
  "23503": "Foreign-key constraint violation",
  "23514": "Check constraint violation",
  "23P01": "Exclusion constraint violation",
  "55P03": "Lock acquisition failed",
  "57014": "Database statement canceled",
  "40P01": "Database deadlock detected",
  "40001": "Serialization failure",
  "25P02": "Database transaction is aborted",
  P0001: "Reviewed SQL guard rejected execution",
  "08006": "Database connection failed",
};

export interface SafeDiagnostic {
  stage: Stage;
  statement?: number;
  sqlstate?: string;
  object?: string;
  constraint?: string;
  function?: string;
  message: string;
}

/** Allowlist, not regex redaction of arbitrary server text. PostgreSQL detail,
 * hint, where, query, parameters, stack and cause can contain secrets. Never copy them. */
export function sanitizeFailure(
  error: unknown,
  stage: Stage,
  statement?: number,
): SafeDiagnostic {
  const e =
    error && typeof error === "object"
      ? (error as Record<string, unknown>)
      : {};
  const code =
    typeof e.code === "string" && Object.hasOwn(messages, e.code)
      ? e.code
      : typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)
        ? e.code
        : undefined;
  const knownObjects = new Set([
    ...tableNames,
    "unitrally_security.context_keys",
    "unitrally_onboarding.recipes",
    "unitrally_onboarding.operators",
    "drizzle.security_activation_batches",
  ]);
  const object =
    typeof e.schema === "string" &&
    typeof e.table === "string" &&
    knownObjects.has(e.schema + "." + e.table)
      ? e.schema + "." + e.table
      : undefined;
  const constraints = new Set<string>();
  try {
    for (const m of loadPackage().migrations)
      for (const match of m.sql.matchAll(/CONSTRAINT\s+"([a-z0-9_]+)"/gi))
        constraints.add(match[1]!);
  } catch {
    /* Diagnostic rendering must still work if package validation failed. */
  }
  const constraint =
    typeof e.constraint === "string" && constraints.has(e.constraint)
      ? e.constraint
      : undefined;
  const functions = new Set([
    "unitrally_security.authorize",
    "unitrally_security.verified_context",
    "unitrally_security.begin_ownership",
    "unitrally_security.consume_ownership",
    "unitrally_buildings.mutate",
    "unitrally_staff.mutate",
  ]);
  const functionName =
    typeof e.function === "string" && functions.has(e.function)
      ? e.function
      : undefined;
  return {
    stage,
    ...(statement === undefined ? {} : { statement }),
    ...(code ? { sqlstate: code } : {}),
    ...(object ? { object } : {}),
    ...(constraint ? { constraint } : {}),
    ...(functionName ? { function: functionName } : {}),
    message:
      typeof e.message === "string" && safeAssertions.has(e.message)
        ? e.message
        : code && messages[code]
          ? messages[code]
          : "Activation step failed; untrusted error text withheld",
  };
}

export class F2DiagnosticError extends SecurityExecutionError {
  constructor(
    outcome: Outcome,
    readonly diagnostic: SafeDiagnostic,
  ) {
    super(outcome);
  }
}

/** Factory MUST open a new read-only transport; never reruns execute or uses the failed client. */
export async function reconcileFailure<T>(
  open: () => Promise<{
    reconcile(): Promise<T>;
    close(): Promise<void>;
  }>,
) {
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  try {
    connection = await open();
    return {
      status: "VERIFIED" as const,
      result: await connection.reconcile(),
    };
  } catch (error) {
    return {
      status: "FAILED" as const,
      diagnostic: sanitizeFailure(error, "reconciliation"),
    };
  } finally {
    await connection?.close().catch(() => {});
  }
}
