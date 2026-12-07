import {
  staffQuery,
  staffCommand,
  staffPage,
  staffReceipt,
  type StaffRepository,
} from "../../lib/staff/contracts";
export function receiptTarget(c: ReturnType<typeof staffCommand.parse>) {
  return ["assign", "invite", "resend"].includes(c.operation)
    ? c.requestId
    : c.operation === "remove"
      ? c.grantId
      : c.operation === "cancel"
        ? c.invitationId
        : c.membershipId;
}
export function createStaffService(repository: StaffRepository) {
  return {
    async list(input: unknown) {
      const q = staffQuery.parse(input),
        r = staffPage.parse(await repository.list(q));
      if (
        r.companyId !== q.companyId ||
        r.mode !== q.mode ||
        r.propertyId !== q.propertyId ||
        r.page !== q.page ||
        r.pageSize !== q.pageSize ||
        (q.mode === "property" &&
          r.members.some(
            (m) =>
              m.id !== q.targetId ||
              m.grants.some((g) => g.propertyId !== q.propertyId),
          ))
      )
        throw new Error("Invalid scoped staff evidence");
      return r;
    },
    async mutate(input: unknown) {
      const c = staffCommand.parse(input),
        r = staffReceipt.parse(await repository.mutate(c));
      if (
        r.companyId !== c.companyId ||
        r.requestId !== c.requestId ||
        r.operation !== c.operation ||
        r.id !== receiptTarget(c)
      )
        throw new Error("Unconfirmed staff mutation");
      return r;
    },
  };
}
