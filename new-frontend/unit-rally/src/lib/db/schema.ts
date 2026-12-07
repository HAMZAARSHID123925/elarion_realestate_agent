import { sql } from "drizzle-orm";
import { identifierSql, identifierCheckSql } from "../validation/identifiers";
import {
  pgTable,
  pgSchema,
  uuid,
  text,
  timestamp,
  boolean,
  integer,
  numeric,
  jsonb,
  unique,
  uniqueIndex,
  index,
  check,
  foreignKey,
  primaryKey,
} from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true });
const identity = () => uuid("id").primaryKey().defaultRandom();
const times = () => ({
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
});
const lifecycle = () => ({
  ...times(),
  archivedAt: instant("archived_at"),
  archivedBy: uuid("archived_by").references(() => profiles.id),
  archiveReason: text("archive_reason"),
  version: integer("version").notNull().default(1),
});
const effective = () => ({
  validFrom: instant("valid_from").notNull(),
  validTo: instant("valid_to"),
  revokedAt: instant("revoked_at"),
});
// Candidate canonical DB algorithm; Unicode/collation parity is an explicit migration review gate.

export const authSchema = pgSchema("unitrally_auth");
// Better Auth core model keys map via explicit adapter schema { user, session, account, verification }.
// Core IDs remain text for SDK compatibility; application identities are separate UUIDs.
export const authUser = authSchema
  .table(
    "user",
    {
      id: text("id").primaryKey(),
      name: text("name").notNull(),
      email: text("email").notNull(),
      emailVerified: boolean("email_verified").notNull().default(false),
      image: text("image"),
      ...times(),
    },
    (t) => [unique("auth_user_email_uq").on(t.email)],
  )
  .enableRLS();
export const authSession = authSchema
  .table(
    "session",
    {
      id: text("id").primaryKey(),
      userId: text("user_id")
        .notNull()
        .references(() => authUser.id, { onDelete: "cascade" }),
      token: text("token").notNull().unique(),
      expiresAt: instant("expires_at").notNull(),
      ipAddress: text("ip_address"),
      userAgent: text("user_agent"),
      ...times(),
    },
    (t) => [
      index("auth_session_user_idx").on(t.userId),
      index("auth_session_expiry_idx").on(t.expiresAt),
    ],
  )
  .enableRLS();
export const authAccount = authSchema
  .table(
    "account",
    {
      id: text("id").primaryKey(),
      userId: text("user_id")
        .notNull()
        .references(() => authUser.id, { onDelete: "cascade" }),
      accountId: text("account_id").notNull(),
      providerId: text("provider_id").notNull(),
      accessToken: text("access_token"),
      refreshToken: text("refresh_token"),
      idToken: text("id_token"),
      accessTokenExpiresAt: instant("access_token_expires_at"),
      refreshTokenExpiresAt: instant("refresh_token_expires_at"),
      scope: text("scope"),
      password: text("password"),
      ...times(),
    },
    (t) => [
      unique("auth_provider_account_uq").on(t.providerId, t.accountId),
      index("auth_account_user_idx").on(t.userId),
    ],
  )
  .enableRLS();
export const authVerification = authSchema
  .table(
    "verification",
    {
      id: text("id").primaryKey(),
      identifier: text("identifier").notNull(),
      value: text("value").notNull(),
      expiresAt: instant("expires_at").notNull(),
      ...times(),
    },
    (t) => [index("auth_verification_identifier_idx").on(t.identifier)],
  )
  .enableRLS();

export const profiles = pgTable(
  "profiles",
  {
    id: identity(),
    authIssuer: text("auth_issuer").notNull(),
    authSubject: text("auth_subject")
      .notNull()
      .references(() => authUser.id),
    displayName: text("display_name").notNull(),
    suspendedAt: instant("suspended_at"),
    ...times(),
  },
  (t) => [
    unique("profile_identity_uq").on(t.authIssuer, t.authSubject),
    unique("profile_auth_subject_uq").on(t.authSubject),
  ],
).enableRLS();
export const companies = pgTable("companies", {
  id: identity(),
  name: text("name").notNull(),
  timezone: text("timezone"),
  suspendedAt: instant("suspended_at"),
  ...lifecycle(),
}).enableRLS();
export const companyMemberships = pgTable(
  "company_memberships",
  {
    id: identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id),
    suspendedAt: instant("suspended_at"),
    ...effective(),
    ...times(),
    authorizationVersion: integer("authorization_version").notNull().default(1),
  },
  (t) => [
    unique("membership_company_id_uq").on(t.companyId, t.id),
    unique("membership_identity_uq").on(t.companyId, t.userId),
    check(
      "membership_dates",
      sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`,
    ),
  ],
).enableRLS();

export const properties = pgTable(
  "properties",
  {
    id: identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    address: jsonb("address"),
    ...lifecycle(),
  },
  (t) => [
    unique("property_company_id_uq").on(t.companyId, t.id),
    index("property_company_idx").on(t.companyId),
  ],
).enableRLS();
export const blocks = pgTable(
  "blocks",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").generatedAlwaysAs(sql.raw(identifierSql("name"))),
    ...lifecycle(),
  },
  (t) => [
    unique("block_parent_id_uq").on(t.companyId, t.propertyId, t.id),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    uniqueIndex("block_active_name_uq")
      .on(t.companyId, t.propertyId, t.nameKey)
      .where(sql`${t.archivedAt} IS NULL`),
    check("block_name_nonempty", sql.raw(identifierCheckSql("name_key"))),
  ],
).enableRLS();
export const floors = pgTable(
  "floors",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    blockId: uuid("block_id"),
    label: text("label").notNull(),
    labelKey: text("label_key").generatedAlwaysAs(
      sql.raw(identifierSql("label")),
    ),
    levelNumber: integer("level_number"),
    ...lifecycle(),
  },
  (t) => [
    unique("floor_parent_id_uq").on(t.companyId, t.propertyId, t.id),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.blockId],
      foreignColumns: [blocks.companyId, blocks.propertyId, blocks.id],
    }),
    uniqueIndex("floor_active_block_label_uq")
      .on(t.companyId, t.propertyId, t.blockId, t.labelKey)
      .where(sql`${t.archivedAt} IS NULL AND ${t.blockId} IS NOT NULL`),
    uniqueIndex("floor_active_no_block_label_uq")
      .on(t.companyId, t.propertyId, t.labelKey)
      .where(sql`${t.archivedAt} IS NULL AND ${t.blockId} IS NULL`),
    check("floor_label_nonempty", sql.raw(identifierCheckSql("label_key"))),
  ],
).enableRLS();
export const units = pgTable(
  "units",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    floorId: uuid("floor_id").notNull(),
    unitNumber: text("unit_number").notNull(),
    unitNumberKey: text("unit_number_key").generatedAlwaysAs(
      sql.raw(identifierSql("unit_number")),
    ),
    unitType: text("unit_type"),
    area: numeric("area"),
    areaUnit: text("area_unit"),
    ...lifecycle(),
  },
  (t) => [
    unique("unit_parent_id_uq").on(t.companyId, t.propertyId, t.id),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId, t.floorId],
      foreignColumns: [floors.companyId, floors.propertyId, floors.id],
    }),
    uniqueIndex("unit_active_building_number_uq")
      .on(t.companyId, t.propertyId, t.unitNumberKey)
      .where(sql`${t.archivedAt} IS NULL`),
    check(
      "unit_number_nonempty",
      sql.raw(identifierCheckSql("unit_number_key")),
    ),
    check(
      "unit_area_pair",
      sql`(${t.area} IS NULL AND ${t.areaUnit} IS NULL) OR (${t.area} IS NOT NULL AND ${t.area} > 0 AND ${t.area} < 'Infinity'::numeric AND ${t.areaUnit} IS NOT NULL)`,
    ),
    index("unit_floor_idx").on(t.companyId, t.propertyId, t.floorId),
  ],
).enableRLS();

export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  catalogVersion: integer("catalog_version").notNull(),
  description: text("description").notNull(),
}).enableRLS();
export const roles = pgTable(
  "roles",
  {
    id: identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    name: text("name").notNull(),
    isSystem: boolean("is_system").notNull().default(false),
    ...lifecycle(),
  },
  (t) => [unique("role_company_id_uq").on(t.companyId, t.id)],
).enableRLS();
export const rolePermissions = pgTable(
  "role_permissions",
  {
    companyId: uuid("company_id").notNull(),
    roleId: uuid("role_id").notNull(),
    permissionKey: text("permission_key")
      .notNull()
      .references(() => permissions.key),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.roleId, t.permissionKey] }),
    foreignKey({
      columns: [t.companyId, t.roleId],
      foreignColumns: [roles.companyId, roles.id],
    }),
  ],
).enableRLS();
export const membershipRoles = pgTable(
  "membership_roles",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    roleId: uuid("role_id").notNull(),
    scopeType: text("scope_type").notNull(),
    propertyId: uuid("property_id"),
    grantedBy: uuid("granted_by")
      .notNull()
      .references(() => profiles.id),
    ...effective(),
    ...times(),
  },
  (t) => [
    unique("grant_company_id_uq").on(t.companyId, t.id),
    foreignKey({
      columns: [t.companyId, t.membershipId],
      foreignColumns: [companyMemberships.companyId, companyMemberships.id],
    }),
    foreignKey({
      columns: [t.companyId, t.roleId],
      foreignColumns: [roles.companyId, roles.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check(
      "grant_scope",
      sql`(${t.scopeType} = 'company' AND ${t.propertyId} IS NULL) OR (${t.scopeType} = 'property' AND ${t.propertyId} IS NOT NULL)`,
    ),
    check(
      "grant_dates",
      sql`isfinite(${t.validFrom}) AND (${t.validTo} IS NULL OR (isfinite(${t.validTo}) AND ${t.validTo} > ${t.validFrom})) AND (${t.revokedAt} IS NULL OR isfinite(${t.revokedAt}))`,
    ),
    index("grant_member_scope_idx").on(
      t.companyId,
      t.membershipId,
      t.propertyId,
    ),
  ],
).enableRLS();
export const delegationAuthorities = pgTable(
  "delegation_authorities",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    propertyId: uuid("property_id").notNull(),
    grantedBy: uuid("granted_by")
      .notNull()
      .references(() => profiles.id),
    ...effective(),
    ...times(),
  },
  (t) => [
    unique("delegation_company_id_uq").on(t.companyId, t.id),
    foreignKey({
      columns: [t.companyId, t.membershipId],
      foreignColumns: [companyMemberships.companyId, companyMemberships.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check(
      "delegation_dates",
      sql`${t.validTo} IS NULL OR ${t.validTo} > ${t.validFrom}`,
    ),
  ],
).enableRLS();
export const delegationAllowedRoles = pgTable(
  "delegation_allowed_roles",
  {
    companyId: uuid("company_id").notNull(),
    delegationId: uuid("delegation_id").notNull(),
    roleId: uuid("role_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.delegationId, t.roleId] }),
    foreignKey({
      columns: [t.companyId, t.delegationId],
      foreignColumns: [
        delegationAuthorities.companyId,
        delegationAuthorities.id,
      ],
    }),
    foreignKey({
      columns: [t.companyId, t.roleId],
      foreignColumns: [roles.companyId, roles.id],
    }),
  ],
).enableRLS();
export const delegationAllowedPermissions = pgTable(
  "delegation_allowed_permissions",
  {
    companyId: uuid("company_id").notNull(),
    delegationId: uuid("delegation_id").notNull(),
    permissionKey: text("permission_key")
      .notNull()
      .references(() => permissions.key),
  },
  (t) => [
    primaryKey({ columns: [t.companyId, t.delegationId, t.permissionKey] }),
    foreignKey({
      columns: [t.companyId, t.delegationId],
      foreignColumns: [
        delegationAuthorities.companyId,
        delegationAuthorities.id,
      ],
    }),
  ],
).enableRLS();

export const invitations = pgTable(
  "invitations",
  {
    id: identity(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id),
    inviterMembershipId: uuid("inviter_membership_id").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    tokenDigest: text("token_digest").notNull().unique(),
    dedupeKey: text("dedupe_key").notNull(),
    expiresAt: instant("expires_at").notNull(),
    consumedAt: instant("consumed_at"),
    revokedAt: instant("revoked_at"),
    supersededAt: instant("superseded_at"),
    acceptedBy: uuid("accepted_by").references(() => profiles.id),
    ...times(),
  },
  (t) => [
    unique("invitation_company_id_uq").on(t.companyId, t.id),
    unique("invite_dedupe_uq").on(t.companyId, t.dedupeKey),
    foreignKey({
      columns: [t.companyId, t.inviterMembershipId],
      foreignColumns: [companyMemberships.companyId, companyMemberships.id],
    }),
    check("invite_expiry", sql`${t.expiresAt} > ${t.createdAt}`),
    check(
      "invite_consumption",
      sql`(${t.consumedAt} IS NULL) = (${t.acceptedBy} IS NULL)`,
    ),
  ],
).enableRLS();
export const invitationGrants = pgTable(
  "invitation_grants",
  {
    id: identity(),
    companyId: uuid("company_id").notNull(),
    invitationId: uuid("invitation_id").notNull(),
    roleId: uuid("role_id").notNull(),
    scopeType: text("scope_type").notNull(),
    propertyId: uuid("property_id"),
    grantValidFrom: instant("grant_valid_from").notNull(),
    grantValidTo: instant("grant_valid_to"),
  },
  (t) => [
    foreignKey({
      columns: [t.companyId, t.invitationId],
      foreignColumns: [invitations.companyId, invitations.id],
    }),
    foreignKey({
      columns: [t.companyId, t.roleId],
      foreignColumns: [roles.companyId, roles.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check(
      "invitation_grant_scope",
      sql`(${t.scopeType} = 'company' AND ${t.propertyId} IS NULL) OR (${t.scopeType} = 'property' AND ${t.propertyId} IS NOT NULL)`,
    ),
    check(
      "invitation_grant_dates",
      sql`isfinite(${t.grantValidFrom}) AND (${t.grantValidTo} IS NULL OR (isfinite(${t.grantValidTo}) AND ${t.grantValidTo}>${t.grantValidFrom}))`,
    ),
  ],
).enableRLS();
export const provisioningRequests = pgTable(
  "provisioning_requests",
  {
    id: identity(),
    operatorRef: text("operator_ref").notNull(),
    companyId: uuid("company_id").references(() => companies.id),
    recipientEmail: text("recipient_email").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    completedAt: instant("completed_at"),
    ...times(),
  },
  (t) => [unique("provisioning_company_id_uq").on(t.companyId, t.id)],
).enableRLS();
export const auditEvents = pgTable(
  "audit_events",
  {
    id: identity(),
    companyId: uuid("company_id").references(() => companies.id),
    propertyId: uuid("property_id"),
    provisioningRequestId: uuid("provisioning_request_id").references(
      () => provisioningRequests.id,
    ),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    occurredAt: instant("occurred_at").notNull().defaultNow(),
    beforeRef: text("before_ref"),
    afterRef: text("after_ref"),
    metadata: jsonb("metadata"),
  },
  (t) => [
    foreignKey({
      name: "audit_provisioning_company_fk",
      columns: [t.companyId, t.provisioningRequestId],
      foreignColumns: [provisioningRequests.companyId, provisioningRequests.id],
    }),
    foreignKey({
      columns: [t.companyId, t.propertyId],
      foreignColumns: [properties.companyId, properties.id],
    }),
    check(
      "audit_context",
      sql`(${t.companyId} IS NOT NULL) OR (${t.provisioningRequestId} IS NOT NULL AND ${t.propertyId} IS NULL)`,
    ),
    index("audit_scope_time_idx").on(t.companyId, t.propertyId, t.occurredAt),
  ],
).enableRLS();

// Deliberately no role templates, operational grants, policy helpers, signing keys,
// permissive RLS policies or auth adapter instances. All runtime access remains disabled.
