import "server-only";
import { verifyDevelopmentServiceRole } from "../development/temp-authorization";
import { Client } from "pg";
import type { TLSSocket } from "node:tls";
import { assertTransport, runtimeRoleCheck } from "../../lib/db/security";
import { assertDeliveryRole } from "./delivery-worker";
import type { readMailConfiguration } from "./mail-configuration";
import type { BoundClient } from "../auth/transaction";
export const mailDataBoundary = `SELECT count(*)::int AS exposed FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','f') AND n.nspname !~ '^pg_' AND n.nspname<>'information_schema' AND (has_table_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(CURRENT_USER,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))`;
export function createMailConnection(
  config: Pick<
    NonNullable<ReturnType<typeof readMailConfiguration>>,
    "connection"
  >,
) {
  const clients = new WeakMap<BoundClient, () => void>();
  return {
    async acquire(): Promise<BoundClient> {
      const c = new Client({
        ...config.connection,
        connectionTimeoutMillis: 10000,
        statement_timeout: 15000,
        application_name: "unitrally-mail-worker",
      });
      let selected: string | undefined;
      const channel = c.connection as typeof c.connection & {
        sendSASLInitialResponseMessage(
          mechanism: string,
          response: string,
        ): void;
      };
      const send = channel.sendSASLInitialResponseMessage.bind(channel);
      channel.sendSASLInitialResponseMessage = (mechanism, response) => {
        selected = mechanism;
        return send(mechanism, response);
      };
      const verify = () =>
        assertTransport(
          (c.connection.stream as TLSSocket).authorized === true,
          config.connection.channelBindingRequired,
          selected,
        );
      try {
        await c.connect();
        verify();
      } catch {
        await c.end().catch(() => {});
        throw new Error("Restricted mail connection unavailable");
      }
      const client: BoundClient = {
        query: (sql, values) => c.query(sql, values),
        release: () => {
          void c.end().catch(() => {});
        },
      };
      clients.set(client, verify);
      return client;
    },
    async verify(c: BoundClient) {
      const transport = clients.get(c);
      if (!transport) throw new Error("Unverified mail checkout");
      transport();
      verifyDevelopmentServiceRole(
        (await c.query(runtimeRoleCheck)).rows,
        "unitrally_mail_runtime",
        assertDeliveryRole,
      );
      const rows = (await c.query(mailDataBoundary)).rows;
      if (rows.length !== 1 || rows[0]?.exposed !== 0)
        throw new Error("Mail data boundary denied");
      const functions = (
        await c.query(
          "SELECT count(*)::int AS exposed FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('unitrally_staff','unitrally_security','unitrally_buildings','unitrally_onboarding') AND has_function_privilege(CURRENT_USER,p.oid,'EXECUTE') AND NOT(n.nspname='unitrally_staff' AND p.proname IN ('claim_delivery','delivery_intent','finish_delivery'))",
        )
      ).rows;
      if (functions.length !== 1 || functions[0]?.exposed !== 0)
        throw new Error("Mail function boundary denied");
    },
  };
}
