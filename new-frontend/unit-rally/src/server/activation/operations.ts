import { resolvePrincipal, type SessionReader } from "../auth/session-contract";
import type { SecurityConnection } from "../auth/company-operations";
import { createPostgresBuildingRepository } from "../buildings/postgres-repository";
import { createBuildingService } from "../buildings/service";
import {
  createStaffPostgresRepository,
  type InvitationOutbox,
} from "../staff/postgres-repository";
import { createStaffService } from "../staff/service";
import { dashboardQuery, staffCommand } from "../../lib/staff/contracts";

/** Prepared server composition, never an activation flag. Dependencies are trusted
 * server objects; every call obtains fresh Auth evidence. No session/principal or
 * scoped repository survives between requests, and fixtures are never fallbacks. */
export function createPreparedOperations(dependencies: {
  readSession: SessionReader;
  connection: SecurityConnection;
  outboxForCompany: (companyId: string) => InvitationOutbox | null;
}) {
  const principal = (headers: Headers) =>
    resolvePrincipal(dependencies.readSession, headers);
  return {
    async listBuildings(headers: Headers, input: unknown) {
      const actor = await principal(headers);
      return createBuildingService(
        createPostgresBuildingRepository(dependencies.connection, actor),
      ).list(input);
    },
    async mutateBuilding(headers: Headers, input: unknown) {
      const actor = await principal(headers);
      return createBuildingService(
        createPostgresBuildingRepository(dependencies.connection, actor),
      ).mutate(input);
    },
    async listStaff(headers: Headers, input: unknown) {
      const actor = await principal(headers);
      return createStaffService(
        createStaffPostgresRepository(dependencies.connection, actor),
      ).list(input);
    },
    async mutateStaff(headers: Headers, input: unknown) {
      const actor = await principal(headers),
        command = staffCommand.parse(input);
      const outbox = ["invite", "resend"].includes(command.operation)
        ? dependencies.outboxForCompany(command.companyId)
        : null;
      return createStaffService(
        createStaffPostgresRepository(dependencies.connection, actor, outbox),
      ).mutate(command);
    },
    async dashboard(headers: Headers, input: unknown) {
      const actor = await principal(headers),
        query = dashboardQuery.parse(input);
      return createStaffPostgresRepository(
        dependencies.connection,
        actor,
      ).overview(query);
    },
  };
}
