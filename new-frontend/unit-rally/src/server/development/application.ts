import "server-only";
import { readDevelopmentConfiguration } from "./configuration";
import { createSyntheticEmailSink } from "./email-sink";
import { createDatabaseInfrastructure } from "../../lib/db/client";
import { createDatabaseRateLimiter } from "../auth/rate-limit-database";
import { createPreparedApplication } from "../activation/prepared-application";
import { createEncryptedInvitationOutbox } from "../staff/invitation-outbox";
import { createMailConnection } from "../staff/mail-connection";
import { createInvitationWorker } from "../staff/delivery-worker";
import { createDevelopmentRouteAdapters } from "./route-adapters";
import { assertDevelopmentDatabaseTarget } from "./database-target";

/** Explicit construction for future approved binding; no import-time client,
 * operational key creation, worker scheduling, public inbox or env activation flag. */
export function createDevelopmentApplication() {
  const env = process.env;
  const config = readDevelopmentConfiguration(env);
  const inbox = createSyntheticEmailSink({
    purpose: "isolated-synthetic-development",
    origin: config.origin,
  });
  const infrastructure = createDatabaseInfrastructure();
  const requireLease = () => {
    if (Date.now() >= config.expiresAt)
      throw new Error("Development lease expired; stop and drain services");
  };
  const restricted = infrastructure.securityConnection(config.context);
  const connection = {
    ...restricted,
    verify: async (client: Parameters<typeof restricted.verify>[0]) => {
      requireLease();
      await restricted.verify(client);
      await assertDevelopmentDatabaseTarget(client);
    },
  };
  const outboxForCompany = (companyId: string) =>
    createEncryptedInvitationOutbox({
      companyId,
      keyId: config.delivery.activeId,
      key: config.delivery.activeKey(),
    });
  // Local server is loopback-bound. Share one conservative durable bucket across
  // every caller; do not interpret untrusted Forwarded/X-Forwarded-For headers.
  const limiter = createDatabaseRateLimiter(
    config.rateLimitKey,
    async () => "unitrally-loopback-development-shared",
  );
  const allow = (request: Request, action: string) => {
    requireLease();
    const url = new URL(request.url);
    return url.origin === config.origin
      ? limiter(request, action)
      : Promise.resolve(false);
  };
  const app = createPreparedApplication({
    auth: {
      secret: config.secret,
      origin: config.origin,
      deliverEmail: inbox.deliver,
      allow,
      sessionExpiresIn: 3600,
      sessionUpdateAge: 300,
    },
    connection,
    outboxForCompany,
  });
  const routes = createDevelopmentRouteAdapters({
    connection,
    outboxForCompany,
  });
  const mail = createMailConnection(config.mail);
  return {
    ...app,
    auth: {
      handler: (request: Request) => {
        requireLease();
        return app.auth.handler(request);
      },
      api: {
        getSession: (input: Parameters<typeof app.auth.api.getSession>[0]) => {
          requireLease();
          return app.auth.api.getSession(input);
        },
      },
    },
    onboarding: {
      ...app.onboarding,
      request: (...args: Parameters<typeof app.onboarding.request>) => {
        requireLease();
        return app.onboarding.request(...args);
      },
      enroll: (...args: Parameters<typeof app.onboarding.enroll>) => {
        requireLease();
        return app.onboarding.enroll(...args);
      },
      accept: (...args: Parameters<typeof app.onboarding.accept>) => {
        requireLease();
        return app.onboarding.accept(...args);
      },
      readSession: (...args: Parameters<typeof app.onboarding.readSession>) => {
        requireLease();
        return app.onboarding.readSession(...args);
      },
    },
    expiresAt: config.expiresAt,
    routes,
    inbox,
    worker: createInvitationWorker({
      ...mail,
      verify: async (client) => {
        requireLease();
        await mail.verify(client);
        await assertDevelopmentDatabaseTarget(client);
      },
      delivery: {
        origin: config.origin,
        key: config.delivery.lookup,
        send: inbox.deliver,
      },
    }),
    close: async () => {
      inbox.clear();
      await infrastructure.close();
    },
  };
}
