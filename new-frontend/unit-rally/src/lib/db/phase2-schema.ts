/** Offline Phase 2 model. Kept separate to preserve the frozen Phase 1 package. */
import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  date,
  timestamp,
  unique,
  foreignKey,
  check,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { companies, properties, units } from "./schema";
const id = () => uuid("id").primaryKey().defaultRandom();
const period = () => ({
  startDate: date("start_date").notNull(),
  endDate: date("end_date"),
});
const scope = () => ({
  companyId: uuid("company_id").notNull(),
  propertyId: uuid("property_id").notNull(),
});
export const people = pgTable(
  "people",
  {
    id: id(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    fullName: text("full_name").notNull(),
    resident: boolean("resident").notNull(),
    owner: boolean("owner").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    unique("p2_person_company_id_uq").on(t.companyId, t.id),
    check(
      "p2_person_name",
      sql`length(btrim(${t.fullName})) BETWEEN 1 AND 200`,
    ),
    check("p2_person_role", sql`${t.resident} OR ${t.owner}`),
    check("p2_person_version", sql`${t.version}>0`),
    index("p2_person_directory").on(t.companyId, t.archivedAt, t.fullName),
  ],
).enableRLS();
export const personProperties = pgTable(
  "person_properties",
  { ...scope(), personId: uuid("person_id").notNull() },
  (t) => [
    primaryKey({ columns: [t.companyId, t.propertyId, t.personId] }),
    foreignKey({
      columns: [t.companyId, t.personId],
      foreignColumns: [people.companyId, people.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
  ],
).enableRLS();
export const personContacts = pgTable(
  "person_contacts",
  {
    id: id(),
    companyId: uuid("company_id").notNull(),
    personId: uuid("person_id").notNull(),
    kind: text("kind").notNull(),
    value: text("value").notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.companyId, t.personId],
      foreignColumns: [people.companyId, people.id],
    }),
    unique("p2_person_contact_kind").on(t.companyId, t.personId, t.kind),
    check("p2_contact_kind", sql`${t.kind} IN ('email','phone')`),
    check("p2_contact_size", sql`length(${t.value}) BETWEEN 1 AND 320`),
  ],
).enableRLS();
export const unitOwnerships = pgTable(
  "unit_ownerships",
  {
    id: id(),
    ...scope(),
    unitId: uuid("unit_id").notNull(),
    personId: uuid("person_id").notNull(),
    ...period(),
  },
  (t) => [
    foreignKey({
      columns: [t.companyId, t.propertyId, t.unitId],
      foreignColumns: [units.companyId, units.propertyId, units.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.personId],
      foreignColumns: [
        personProperties.companyId,
        personProperties.propertyId,
        personProperties.personId,
      ],
    }),
    check(
      "p2_ownership_dates",
      sql`${t.endDate} IS NULL OR ${t.endDate}>${t.startDate}`,
    ),
    index("p2_owner_unit_history").on(
      t.companyId,
      t.propertyId,
      t.unitId,
      t.startDate,
    ),
  ],
).enableRLS();
export const occupancies = pgTable(
  "occupancies",
  {
    id: id(),
    ...scope(),
    unitId: uuid("unit_id").notNull(),
    primaryPersonId: uuid("primary_person_id").notNull(),
    ...period(),
  },
  (t) => [
    unique("p2_occupancy_scope_id").on(t.companyId, t.propertyId, t.id),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.unitId],
      foreignColumns: [units.companyId, units.propertyId, units.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.primaryPersonId],
      foreignColumns: [
        personProperties.companyId,
        personProperties.propertyId,
        personProperties.personId,
      ],
    }),
    check(
      "p2_occupancy_dates",
      sql`${t.endDate} IS NULL OR ${t.endDate}>${t.startDate}`,
    ),
    index("p2_occupancy_unit_history").on(
      t.companyId,
      t.propertyId,
      t.unitId,
      t.startDate,
    ),
  ],
).enableRLS();
export const occupancyMembers = pgTable(
  "occupancy_members",
  {
    ...scope(),
    occupancyId: uuid("occupancy_id").notNull(),
    personId: uuid("person_id").notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.companyId, t.propertyId, t.occupancyId, t.personId],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.occupancyId],
      foreignColumns: [
        occupancies.companyId,
        occupancies.propertyId,
        occupancies.id,
      ],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.personId],
      foreignColumns: [
        personProperties.companyId,
        personProperties.propertyId,
        personProperties.personId,
      ],
    }),
    index("p2_members_person").on(t.companyId, t.propertyId, t.personId),
  ],
).enableRLS();
export const occupancyMovements = pgTable(
  "occupancy_movements",
  {
    id: id(),
    ...scope(),
    occupancyId: uuid("occupancy_id").notNull(),
    kind: text("kind").notNull(),
    effectiveDate: date("effective_date").notNull(),
    reason: text("reason"),
  },
  (t) => [
    foreignKey({
      columns: [t.companyId, t.propertyId, t.occupancyId],
      foreignColumns: [
        occupancies.companyId,
        occupancies.propertyId,
        occupancies.id,
      ],
    }),
    unique("p2_movement_once").on(t.companyId, t.occupancyId, t.kind),
    check("p2_movement_kind", sql`${t.kind} IN ('move-in','move-out')`),
    index("p2_movement_scope").on(t.companyId, t.propertyId, t.effectiveDate),
  ],
).enableRLS();
export const occupancyWorkspaces = pgTable(
  "occupancy_workspaces",
  { ...scope(), revision: integer("revision").notNull().default(0) },
  (t) => [
    primaryKey({ columns: [t.companyId, t.propertyId] }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check("p2_workspace_revision", sql`${t.revision}>=0`),
  ],
).enableRLS();

export const occupancyRequests = pgTable(
  "occupancy_requests",
  { id: id(), ...scope(), digest: text("digest").notNull() },
  (t) => [
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check("p2_request_digest", sql`${t.digest} ~ '^[a-f0-9]{64}$'`),
  ],
).enableRLS();
