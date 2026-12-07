import type { QueryClient } from "../../scripts/lib/phase1-migration-package";
/** Real backend independence must be established before any test writes. A
 * size-one PGlite/pool queue is deliberately rejected rather than called a race. */
export async function independentBackends(a: QueryClient, b: QueryClient) {
  const ids = await Promise.all(
    [a, b].map(
      async (c) => (await c.query("SELECT pg_backend_pid() AS pid")).rows,
    ),
  );
  if (
    ids.some((rows) => rows.length !== 1 || typeof rows[0]?.pid !== "number") ||
    ids[0]![0]!.pid === ids[1]![0]!.pid
  )
    throw new Error("Two independent PostgreSQL backends required");
}
export function localDisposableOptions(
  value: string,
  confirmation: string | undefined,
) {
  const u = new URL(value);
  if (
    confirmation !== "unitrally-native-disposable" ||
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
    decodeURIComponent(u.pathname) !== "/unitrally_native_test" ||
    u.search ||
    u.hash
  )
    throw new Error(
      "Verified disposable loopback PostgreSQL test target required",
    );
  return {
    host: u.hostname,
    port: Number(u.port || 5432),
    database: "unitrally_native_test",
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
  };
}
