import "server-only";
import { verifyDevelopmentServiceRole } from "../../server/development/temp-authorization";

import { Client, Pool, type ClientConfig } from "pg";
import type { TLSSocket } from "node:tls";
import { readRuntimeConnectionOptions } from "./environment";
import {
  assertRestrictedRole,
  assertRuntimeDataBoundary,
  assertTransport,
  runtimeRoleCheck,
  runtimeDataBoundaryCheck,
} from "./security";
import type { ContextConfiguration } from "../../server/auth/identity-context";
import type { SecurityConnection } from "../../server/auth/company-operations";

/** Verification-only infrastructure. Business access stays disabled pending RLS. */
export function createDatabaseInfrastructure() {
  const options = readRuntimeConnectionOptions(process.env);
  // Pinned pg internal contract: capture selected mechanism, not offered list.
  // Offline contract test required on upgrades; live TLS remains a review gate.
  class VerifiedClient extends Client {
    selectedMechanism: string | undefined;
    constructor(config?: ClientConfig) {
      super(config);
      const connection = this.connection as typeof this.connection & {
        sendSASLInitialResponseMessage(
          mechanism: string,
          response: string,
        ): void;
      };
      const send = connection.sendSASLInitialResponseMessage.bind(connection);
      connection.sendSASLInitialResponseMessage = (
        mechanism: string,
        response: string,
      ) => {
        this.selectedMechanism = mechanism;
        return send(mechanism, response);
      };
    }
    verifyTransport() {
      assertTransport(
        (this.connection.stream as TLSSocket).authorized === true,
        options.channelBindingRequired,
        this.selectedMechanism,
      );
    }
  }
  const pool = new Pool({
    ...options,
    Client: VerifiedClient,
    max: 3,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    statement_timeout: 10_000,
    application_name: "unit-rally",
  });
  // No raw pool is exposed to routes. Only reviewed server composition may bind
  // fixed security RPCs using this checkout; live activation remains code-gated.
  // Validate every checkout including reused connections; never admin fallback.
  return {
    securityConnection(context: ContextConfiguration): SecurityConnection {
      return {
        context,
        acquire: () => pool.connect(),
        verify: async (client) => {
          if (!(client instanceof VerifiedClient))
            throw new Error("Unexpected database client");
          client.verifyTransport();
          verifyDevelopmentServiceRole(
            (await client.query(runtimeRoleCheck)).rows,
            "unitrally_runtime",
            assertRestrictedRole,
          );
          assertRuntimeDataBoundary(
            (await client.query(runtimeDataBoundaryCheck)).rows,
          );
        },
      };
    },
    verifyConnection: async () => {
      const c = await pool.connect();
      let failed = true;
      try {
        if (!(c instanceof VerifiedClient)) throw new Error();
        c.verifyTransport();
        await c.query("BEGIN READ ONLY");
        await c.query("SET LOCAL search_path=pg_catalog,pg_temp");
        verifyDevelopmentServiceRole(
          (await c.query(runtimeRoleCheck)).rows,
          "unitrally_runtime",
          assertRestrictedRole,
        );
        assertRuntimeDataBoundary(
          (await c.query(runtimeDataBoundaryCheck)).rows,
        );
        const r = (await c.query("SELECT 1 AS connected")).rows;
        if (r.length !== 1 || r[0]?.connected !== 1) throw new Error();
        await c.query("COMMIT");
        failed = false;
        return { connected: true as const };
      } catch {
        await c.query("ROLLBACK").catch(() => {});
        throw new Error(
          "Restricted runtime connectivity failed; details suppressed",
        );
      } finally {
        c.release(failed);
      }
    },
    close: () => pool.end(),
  };
}
