import "server-only";
import { sql } from "drizzle-orm";
import { withRestrictedAuthDatabase } from "./database";
import { createDurableRateLimiter } from "./rate-limit";
export function createDatabaseRateLimiter(
  key: Buffer,
  clientAddress: (request: Request) => Promise<string | null>,
) {
  return createDurableRateLimiter({
    key,
    clientAddress,
    take: (bucket, action) =>
      withRestrictedAuthDatabase(async (db) => {
        const rows = (
          await db.execute(
            sql`SELECT unitrally_security.take_rate_limit(${bucket}::text,${action}::text) AS allowed`,
          )
        ).rows;
        return rows.length === 1 && rows[0]?.allowed === true;
      }),
  });
}
