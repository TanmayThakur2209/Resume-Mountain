import { relations, sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgEnum, pgTable, timestamp, unique, uuid, varchar, char } from "drizzle-orm/pg-core";
import { auditEventTypes } from "../../../shared/schemas/audit.ts";
import { organizationMemberships } from "./memberships.ts";
import { organizations } from "./organizations.ts";
import { users } from "./users.ts";

export const auditActorType = pgEnum("audit_actor_type", ["user", "system"]);
export const auditEventType = pgEnum("audit_event_type", auditEventTypes);

export const authSessions = pgTable("auth_sessions", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  tokenDigest: char("token_digest", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
}, (table) => [
  foreignKey({ name: "auth_sessions_membership_fk", columns: [table.organizationId, table.userId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("auth_sessions_org_id_uq").on(table.organizationId, table.id),
  unique("auth_sessions_token_digest_uq").on(table.tokenDigest),
  index("auth_sessions_org_user_active_idx").on(table.organizationId, table.userId, table.revokedAt),
  index("auth_sessions_expiration_idx").on(table.expiresAt),
  check("auth_sessions_token_digest_ck", sql`${table.tokenDigest} ~ '^[a-f0-9]{64}$'`),
  check("auth_sessions_expiration_ck", sql`${table.expiresAt} > ${table.createdAt}`),
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id"),
  actorType: auditActorType("actor_type").notNull(),
  actorUserId: uuid("actor_user_id"),
  eventType: auditEventType("event_type").notNull(),
  resourceType: varchar("resource_type", { length: 64 }).notNull(),
  resourceId: uuid("resource_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  requestId: varchar("request_id", { length: 128 }),
}, (table) => [
  foreignKey({ name: "audit_events_organization_fk", columns: [table.organizationId], foreignColumns: [organizations.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "audit_events_actor_membership_fk", columns: [table.organizationId, table.actorUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("audit_events_org_id_uq").on(table.organizationId, table.id),
  index("audit_events_org_time_idx").on(table.organizationId, table.occurredAt, table.id),
  index("audit_events_actor_time_idx").on(table.organizationId, table.actorUserId, table.occurredAt),
  index("audit_events_resource_idx").on(table.organizationId, table.resourceType, table.resourceId),
  index("audit_events_type_time_idx").on(table.organizationId, table.eventType, table.occurredAt),
  index("audit_events_time_idx").on(table.occurredAt),
  check("audit_events_actor_scope_ck", sql`(${table.actorType} = 'system' and ${table.actorUserId} is null) or (${table.actorType} = 'user' and ${table.actorUserId} is not null and ${table.organizationId} is not null)`),
  check("audit_events_resource_ck", sql`(${table.eventType} = 'auth.login_failed' and ${table.organizationId} is null and ${table.resourceId} is null) or (${table.eventType} <> 'auth.login_failed' and ${table.organizationId} is not null and ${table.resourceId} is not null)`),
]);

export const authSessionRelations = relations(authSessions, ({ one }) => ({ membership: one(organizationMemberships, { fields: [authSessions.organizationId, authSessions.userId], references: [organizationMemberships.organizationId, organizationMemberships.userId] }) }));
export const auditEventRelations = relations(auditEvents, ({ one }) => ({ organization: one(organizations, { fields: [auditEvents.organizationId], references: [organizations.id] }), actor: one(users, { fields: [auditEvents.actorUserId], references: [users.id] }) }));

export type AuthSessionRecord = typeof authSessions.$inferSelect;
export type AuditEventRecord = typeof auditEvents.$inferSelect;
