import { createHash } from "node:crypto";
import { assertPrincipal, type Principal } from "../auth/session-contract";
import { createLocalOccupancyRepository } from "../../lib/occupancy/local-repository";
import {
  snapshotSchema,
  commandSchema,
  type OccupancyRepository,
  type OccupancyScope,
  type OccupancyState,
  type OccupancySnapshot,
  type LocalAudit,
  type OccupancyCommand,
  type Operation,
} from "../../lib/occupancy/contracts";
import type { QueryClient } from "../../../scripts/lib/phase1-migration-package";

/** Server-only integration contract. The provider must bind the existing signed
 * transaction context, reload module-specific approval/current scoped grants,
 * use only restricted credentials, and commit/rollback the callback and audit
 * atomically. No approved Phase 2 provider exists yet. Never accept it from HTTP. */
export interface Phase2UnitOfWork {
  run<T>(
    principal: Principal,
    propertyId: string,
    operation: Operation,
    work: (tx: {
      client: QueryClient;
      scope: OccupancyScope;
      appendAudit: (event: LocalAudit) => Promise<void>;
    }) => Promise<T>,
  ): Promise<T>;
}
export function createPreparedPostgresOccupancyRepository(
  uow: Phase2UnitOfWork,
  principal: Principal,
): OccupancyRepository {
  async function load(
    c: QueryClient,
    a: OccupancyScope,
    propertyId: string,
  ): Promise<OccupancySnapshot> {
    const v = [a.companyId, propertyId];
    const people = (
      await c.query(
        `SELECT p.id,p.company_id AS "companyId",p.full_name AS name,p.resident,p.owner,(p.archived_at IS NOT NULL) archived,
   ARRAY(SELECT x.property_id::text FROM public.person_properties x WHERE x.company_id=p.company_id AND x.person_id=p.id ORDER BY x.property_id) AS "propertyIds",
   coalesce((SELECT value FROM public.person_contacts WHERE company_id=p.company_id AND person_id=p.id AND kind='email'),'') email,
   coalesce((SELECT value FROM public.person_contacts WHERE company_id=p.company_id AND person_id=p.id AND kind='phone'),'') phone
   FROM public.people p JOIN public.person_properties pp ON pp.company_id=p.company_id AND pp.person_id=p.id WHERE pp.company_id=$1 AND pp.property_id=$2 ORDER BY p.full_name,p.id`,
        v,
      )
    ).rows;
    const units = (
      await c.query(
        `SELECT u.id,u.company_id AS "companyId",u.property_id AS "propertyId",u.unit_number AS name,p.name AS building,
   (u.archived_at IS NULL AND f.archived_at IS NULL AND p.archived_at IS NULL AND (f.block_id IS NULL OR b.archived_at IS NULL)) active
   FROM public.units u JOIN public.properties p ON p.company_id=u.company_id AND p.id=u.property_id JOIN public.floors f ON f.company_id=u.company_id AND f.property_id=u.property_id AND f.id=u.floor_id LEFT JOIN public.blocks b ON b.company_id=f.company_id AND b.property_id=f.property_id AND b.id=f.block_id WHERE u.company_id=$1 AND u.property_id=$2 ORDER BY u.unit_number,u.id`,
        v,
      )
    ).rows;
    const period = `id,company_id AS "companyId",property_id AS "propertyId",unit_id AS "unitId",start_date::text AS start,end_date::text AS end`;
    const ownerships = (
      await c.query(
        `SELECT ${period},person_id AS "personId" FROM public.unit_ownerships WHERE company_id=$1 AND property_id=$2 ORDER BY start_date,id`,
        v,
      )
    ).rows;
    const households = (
      await c.query(
        `SELECT ${period},primary_person_id AS "primaryPersonId",ARRAY(SELECT m.person_id::text FROM public.occupancy_members m WHERE m.company_id=o.company_id AND m.property_id=o.property_id AND m.occupancy_id=o.id ORDER BY m.person_id) AS "personIds" FROM public.occupancies o WHERE company_id=$1 AND property_id=$2 ORDER BY start_date,id`,
        v,
      )
    ).rows;
    const movements = (
      await c.query(
        `SELECT id,company_id AS "companyId",property_id AS "propertyId",occupancy_id AS "occupancyId",kind,effective_date::text AS date FROM public.occupancy_movements WHERE company_id=$1 AND property_id=$2 ORDER BY effective_date,id`,
        v,
      )
    ).rows;
    const revision = (
      await c.query(
        "SELECT revision FROM public.occupancy_workspaces WHERE company_id=$1 AND property_id=$2",
        v,
      )
    ).rows;
    // SQL field mapping is repeated in the service snapshot validator before UI use.
    return snapshotSchema.parse({
      revision: Number(revision[0]?.revision ?? 0),
      people,
      units,
      ownerships,
      households,
      movements,
    });
  }
  function assertScope(
    a: OccupancyScope,
    propertyId: string,
    operation: Operation,
    companyId?: string,
  ) {
    if (
      !a.active ||
      !a.propertyIds.includes(propertyId) ||
      !a.operations.includes(operation) ||
      (companyId && companyId !== a.companyId)
    )
      throw Error("Access denied.");
  }
  async function persist(
    c: QueryClient,
    a: OccupancyScope,
    x: OccupancyCommand,
  ) {
    const v = [a.companyId, x.propertyId, x.id];
    if (x.operation === "save-person") {
      await c.query(
        `INSERT INTO public.people(id,company_id,full_name,resident,owner) VALUES($2,$1,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET full_name=$3,resident=$4,owner=$5,version=people.version+1 WHERE people.company_id=$1`,
        [a.companyId, x.id, x.fields.name, x.fields.resident, x.fields.owner],
      );
      await c.query(
        "INSERT INTO public.person_properties(company_id,property_id,person_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        v,
      );
      for (const kind of ["email", "phone"] as const) {
        if (x.fields[kind])
          await c.query(
            "INSERT INTO public.person_contacts(company_id,person_id,kind,value) VALUES($1,$2,$3,$4) ON CONFLICT(company_id,person_id,kind) DO UPDATE SET value=$4",
            [a.companyId, x.id, kind, x.fields[kind]],
          );
        else
          await c.query(
            "DELETE FROM public.person_contacts WHERE company_id=$1 AND person_id=$2 AND kind=$3",
            [a.companyId, x.id, kind],
          );
      }
    } else if (
      x.operation === "archive-person" ||
      x.operation === "restore-person"
    )
      await c.query(
        "UPDATE public.people SET archived_at=CASE WHEN $3::boolean THEN clock_timestamp() ELSE NULL END,version=version+1 WHERE company_id=$1 AND id=$2",
        [a.companyId, x.id, x.operation === "archive-person"],
      );
    else if (x.operation === "assign-owner")
      await c.query(
        "INSERT INTO public.unit_ownerships(company_id,property_id,id,unit_id,person_id,start_date) VALUES($1,$2,$3,$4,$5,$6)",
        [...v, x.unitId, x.personId, x.start],
      );
    else if (x.operation === "end-ownership")
      await c.query(
        "UPDATE public.unit_ownerships SET end_date=$4 WHERE company_id=$1 AND property_id=$2 AND id=$3",
        [...v, x.end],
      );
    else if (x.operation === "move-in") {
      await c.query(
        "INSERT INTO public.occupancies(company_id,property_id,id,unit_id,primary_person_id,start_date) VALUES($1,$2,$3,$4,$5,$6)",
        [...v, x.unitId, x.primaryPersonId, x.start],
      );
      for (const personId of x.personIds)
        await c.query(
          "INSERT INTO public.occupancy_members(company_id,property_id,occupancy_id,person_id) VALUES($1,$2,$3,$4)",
          [...v, personId],
        );
    } else
      await c.query(
        "UPDATE public.occupancies SET end_date=$4 WHERE company_id=$1 AND property_id=$2 AND id=$3",
        [...v, x.end],
      );
    if (x.operation === "move-in" || x.operation === "move-out")
      await c.query(
        "INSERT INTO public.occupancy_movements(id,company_id,property_id,occupancy_id,kind,effective_date,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          x.requestId,
          a.companyId,
          x.propertyId,
          x.id,
          x.operation,
          x.operation === "move-in" ? x.start : x.end,
          "reason" in x ? x.reason : null,
        ],
      );
  }
  return {
    snapshot(propertyId) {
      assertPrincipal(principal);
      return uow.run(
        principal,
        propertyId,
        "read",
        async ({ client, scope }) => {
          assertScope(scope, propertyId, "read");
          return load(client, scope, propertyId);
        },
      );
    },
    mutate(raw) {
      const x = commandSchema.parse(raw);
      assertPrincipal(principal);
      return uow.run(
        principal,
        x.propertyId,
        x.operation,
        async ({ client, scope, appendAudit }) => {
          assertScope(scope, x.propertyId, x.operation, x.companyId);
          await client.query(
            "INSERT INTO public.occupancy_workspaces(company_id,property_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
            [scope.companyId, x.propertyId],
          );
          await client.query(
            "SELECT revision FROM public.occupancy_workspaces WHERE company_id=$1 AND property_id=$2 FOR UPDATE",
            [scope.companyId, x.propertyId],
          );
          const digest = createHash("sha256")
            .update(JSON.stringify(x))
            .digest("hex");
          const receipt = (
            await client.query(
              "SELECT digest FROM public.occupancy_requests WHERE company_id=$1 AND property_id=$2 AND id=$3",
              [scope.companyId, x.propertyId, x.requestId],
            )
          ).rows;
          if (receipt.length) {
            if (receipt.length !== 1 || receipt[0]?.digest !== digest)
              throw Error("Request identifier conflict.");
            return;
          }
          const snapshot = await load(client, scope, x.propertyId);
          let event: LocalAudit | undefined;
          const spec = createLocalOccupancyRepository(
            { ...snapshot, audit: [] } as OccupancyState,
            () => scope,
            (e) => {
              event = e;
            },
          );
          await spec.mutate(x);
          await persist(client, scope, x);
          if (!event) throw Error("Missing atomic audit evidence");
          await appendAudit(event);
          await client.query(
            "UPDATE public.occupancy_workspaces SET revision=revision+1 WHERE company_id=$1 AND property_id=$2",
            [scope.companyId, x.propertyId],
          );
          await client.query(
            "INSERT INTO public.occupancy_requests(id,company_id,property_id,digest) VALUES($1,$2,$3,$4)",
            [x.requestId, scope.companyId, x.propertyId, digest],
          );
        },
      );
    },
  };
}
