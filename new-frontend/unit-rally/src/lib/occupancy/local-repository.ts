import {
  commandSchema,
  overlaps,
  type OccupancyState,
  type OccupancyScope,
  type OccupancyRepository,
  type OccupancyCommand,
} from "./contracts";

/** Isolated transactional specification/demo repository. Never browser persistence or production authorization. */
export function createLocalOccupancyRepository(
  initial: OccupancyState,
  scope: () => OccupancyScope,
  auditCheck: (event: OccupancyState["audit"][number]) => void = () => {},
): OccupancyRepository {
  let state = structuredClone(initial);
  const receipts = new Map<string, string>();
  function authorize(
    propertyId: string,
    operation: OccupancyScope["operations"][number],
    companyId?: string,
  ) {
    const a = scope();
    if (
      !a.active ||
      !a.propertyIds.includes(propertyId) ||
      !a.operations.includes(operation) ||
      (companyId && a.companyId !== companyId)
    )
      throw Error("Access denied.");
    return a;
  }
  return {
    async snapshot(propertyId) {
      const a = authorize(propertyId, "read");
      const belongs = (v: { companyId: string; propertyId: string }) =>
        v.companyId === a.companyId && v.propertyId === propertyId;
      return structuredClone({
        revision: state.revision,
        people: state.people.filter(
          (p) =>
            p.companyId === a.companyId && p.propertyIds.includes(propertyId),
        ),
        units: state.units.filter(belongs),
        ownerships: state.ownerships.filter(belongs),
        households: state.households.filter(belongs),
        movements: state.movements.filter(belongs),
      });
    },
    async mutate(raw) {
      const c = commandSchema.parse(raw),
        a = authorize(c.propertyId, c.operation, c.companyId),
        fingerprint = JSON.stringify(c),
        receipt = receipts.get(c.requestId);
      if (receipt) {
        if (receipt !== fingerprint)
          throw Error("Request identifier conflict.");
        return;
      }
      if (c.expectedRevision !== state.revision)
        throw Error("Workspace changed. Reload before retrying.");
      const next = structuredClone(state);
      const person = (id: string) => {
        const p = next.people.find(
          (p) =>
            p.id === id &&
            p.companyId === c.companyId &&
            p.propertyIds.includes(c.propertyId),
        );
        if (!p || p.archived)
          throw Error("Person is unavailable in this property.");
        return p;
      };
      const unit = (id: string) => {
        const u = next.units.find(
          (u) =>
            u.id === id &&
            u.companyId === c.companyId &&
            u.propertyId === c.propertyId &&
            u.active,
        );
        if (!u) throw Error("Unit is unavailable in this property.");
        return u;
      };
      const findPeriod = <
        T extends {
          id: string;
          companyId: string;
          propertyId: string;
          end: string | null;
        },
      >(
        items: T[],
      ) => {
        const p = items.find(
          (p) =>
            p.id === c.id &&
            p.companyId === c.companyId &&
            p.propertyId === c.propertyId,
        );
        if (!p || p.end) throw Error("Record is unavailable or already ended.");
        return p;
      };
      if (c.operation === "save-person") {
        const p = next.people.find((p) => p.id === c.id);
        if (p) {
          person(c.id);
          if (p.propertyIds.some((id) => !a.propertyIds.includes(id)))
            throw Error(
              "Shared contact editing requires access to all linked properties.",
            );
          if (
            (!c.fields.resident &&
              next.households.some(
                (h) =>
                  h.personIds.includes(p.id) &&
                  (h.end === null ||
                    h.end > new Date().toISOString().slice(0, 10)),
              )) ||
            (!c.fields.owner &&
              next.ownerships.some(
                (o) =>
                  o.personId === p.id &&
                  (o.end === null ||
                    o.end > new Date().toISOString().slice(0, 10)),
              ))
          )
            throw Error("End active relationships before removing this role.");
          Object.assign(p, c.fields);
        } else
          next.people.push({
            ...c.fields,
            id: c.id,
            companyId: c.companyId,
            propertyIds: [c.propertyId],
            archived: false,
          });
      } else if (
        c.operation === "archive-person" ||
        c.operation === "restore-person"
      ) {
        const p = next.people.find(
          (p) =>
            p.id === c.id &&
            p.companyId === c.companyId &&
            p.propertyIds.includes(c.propertyId),
        );
        if (!p || p.propertyIds.some((id) => !a.propertyIds.includes(id)))
          throw Error("Person is unavailable.");
        if (
          c.operation === "archive-person" &&
          (next.households.some(
            (h) =>
              h.personIds.includes(p.id) &&
              (!h.end || h.end > new Date().toISOString().slice(0, 10)),
          ) ||
            next.ownerships.some(
              (o) =>
                o.personId === p.id &&
                (!o.end || o.end > new Date().toISOString().slice(0, 10)),
            ))
        )
          throw Error("End active relationships before archiving this person.");
        p.archived = c.operation === "archive-person";
      } else if (c.operation === "assign-owner") {
        unit(c.unitId);
        if (!person(c.personId).owner) throw Error("Select an owner.");
        if (
          next.ownerships.some((o) => o.id === c.id) ||
          next.ownerships.some(
            (o) =>
              o.personId === c.personId &&
              o.unitId === c.unitId &&
              overlaps(o, { ...c, end: null }),
          )
        )
          throw Error("Duplicate or overlapping ownership relationship.");
        next.ownerships.push({
          id: c.id,
          companyId: c.companyId,
          propertyId: c.propertyId,
          unitId: c.unitId,
          personId: c.personId,
          start: c.start,
          end: null,
        });
      } else if (c.operation === "end-ownership") {
        const p = findPeriod(next.ownerships);
        if (c.end <= p.start) throw Error("End date must follow start date.");
        p.end = c.end;
      } else if (c.operation === "move-in") {
        unit(c.unitId);
        if (
          new Set(c.personIds).size !== c.personIds.length ||
          !c.personIds.includes(c.primaryPersonId)
        )
          throw Error(
            "Choose unique household members and a primary contact from the household.",
          );
        for (const id of c.personIds)
          if (!person(id).resident)
            throw Error("Every household member must be a resident.");
        if (
          next.households.some((h) => h.id === c.id) ||
          next.households.some(
            (h) =>
              h.companyId === c.companyId &&
              h.unitId === c.unitId &&
              overlaps(h, { ...c, end: null }),
          )
        )
          throw Error(
            "This unit already has an overlapping household. End its occupancy first.",
          );
        next.households.push({
          id: c.id,
          companyId: c.companyId,
          propertyId: c.propertyId,
          unitId: c.unitId,
          personIds: c.personIds,
          primaryPersonId: c.primaryPersonId,
          start: c.start,
          end: null,
        });
        next.movements.push({
          id: c.requestId,
          companyId: c.companyId,
          propertyId: c.propertyId,
          occupancyId: c.id,
          kind: "move-in",
          date: c.start,
        });
      } else if (c.operation === "move-out") {
        const h = findPeriod(next.households);
        if (c.end <= h.start)
          throw Error("Move-out boundary must follow move-in date.");
        h.end = c.end;
        next.movements.push({
          id: c.requestId,
          companyId: c.companyId,
          propertyId: c.propertyId,
          occupancyId: c.id,
          kind: "move-out",
          date: c.end,
        });
      }
      const event = {
        requestId: c.requestId,
        companyId: c.companyId,
        propertyId: c.propertyId,
        actor: a.actor,
        action: c.operation,
        entityId: c.id,
      };
      auditCheck(event);
      next.audit.push(event);
      next.revision++;
      state = next;
      receipts.set(c.requestId, fingerprint);
    },
  };
}
export type { OccupancyCommand };
