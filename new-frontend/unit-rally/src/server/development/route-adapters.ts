import { assertPrincipal, type Principal } from "../auth/session-contract";
import type { SecurityConnection } from "../auth/company-operations";
import { createPostgresBuildingRepository } from "../buildings/postgres-repository";
import {
  createStaffPostgresRepository,
  type InvitationOutbox,
} from "../staff/postgres-repository";
import { staffCommand } from "../../lib/staff/contracts";

/** Same repository contracts used by existing secure pages/actions. No demo fallback. */
export function createDevelopmentRouteAdapters(input: {
  connection: SecurityConnection;
  outboxForCompany: (companyId: string) => InvitationOutbox | null;
}) {
  return {
    building(principal: Principal) {
      assertPrincipal(principal);
      return createPostgresBuildingRepository(input.connection, principal);
    },
    staff(principal: Principal) {
      assertPrincipal(principal);
      const read = createStaffPostgresRepository(input.connection, principal);
      return {
        ...read,
        mutate: (value: Parameters<typeof read.mutate>[0]) => {
          const command = staffCommand.parse(value);
          const outbox = ["invite", "resend"].includes(command.operation)
            ? input.outboxForCompany(command.companyId)
            : null;
          return createStaffPostgresRepository(
            input.connection,
            principal,
            outbox,
          ).mutate(command);
        },
      };
    },
  };
}
