import "server-only";
import { verifyDevelopmentServiceRole } from "../development/temp-authorization";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  assertAuthRole,
  authDataBoundaryCheck,
  readAuthConnectionOptions,
} from "./environment";
import { assertTransport, runtimeRoleCheck } from "../../lib/db/security";
import { assertDevelopmentDatabaseTarget } from "../development/database-target";

/** Prepared, unused connection boundary. A fresh restricted client per operation
 * avoids stale app-side pooled privilege evidence. No owner fallback or auto-DDL.
 * No route calls this until separately reviewed activation. */
export async function withRestrictedAuthDatabase<T>(
  work: (database: NodePgDatabase<Record<string, unknown>>) => Promise<T>,
): Promise<T> {
  const options = readAuthConnectionOptions(process.env);
  const client = new Client({
    ...options,
    connectionTimeoutMillis: 10000,
    statement_timeout: 10000,
    application_name: "unitrally-auth",
  });
  let selected: string | undefined;
  const connection = client.connection as typeof client.connection & {
    sendSASLInitialResponseMessage(mechanism: string, response: string): void;
  };
  const send = connection.sendSASLInitialResponseMessage.bind(connection);
  connection.sendSASLInitialResponseMessage = (mechanism, response) => {
    selected = mechanism;
    return send(mechanism, response);
  };
  try {
    await client.connect();
    assertTransport(
      (client.connection.stream as TLSSocket).authorized === true,
      options.channelBindingRequired,
      selected,
    );
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL search_path = pg_catalog, pg_temp");
    await assertDevelopmentDatabaseTarget(client);
    verifyDevelopmentServiceRole(
      (await client.query(runtimeRoleCheck)).rows,
      "unitrally_auth_runtime",
      assertAuthRole,
    );
    const boundary = (await client.query(authDataBoundaryCheck)).rows;
    if (boundary.length !== 1 || boundary[0]?.exposed !== 0)
      throw new Error("Auth access outside private models");
    await client.query("COMMIT");
    // Explicit table mappings in createAuth qualify all four private Auth tables.
    return await work(drizzle(client));
  } catch {
    throw new Error(
      "Restricted Auth database operation failed; details suppressed",
    );
  } finally {
    try {
      await client.end();
    } catch {
      /* Suppress driver/transport details on shutdown. */
    }
  }
}
