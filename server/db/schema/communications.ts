import { check, foreignKey, index, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { applications } from "./applications.ts";
import { organizationMemberships } from "./memberships.ts";

export const communicationStatus = pgEnum("communication_status", ["draft", "sending", "sent", "simulated", "failed"]);

export const communications = pgTable("communications", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  updatedByUserId: uuid("updated_by_user_id").notNull(),
  recipientEmail: varchar("recipient_email", { length: 320 }).notNull(),
  subject: varchar("subject", { length: 300 }).notNull(),
  body: text("body").notNull(),
  status: communicationStatus("status").notNull().default("draft"),
  approvedByUserId: uuid("approved_by_user_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true, mode: "date" }),
  approvedContentHash: varchar("approved_content_hash", { length: 64 }),
  idempotencyKey: uuid("idempotency_key"),
  deliveryProvider: varchar("delivery_provider", { length: 32 }),
  sentByUserId: uuid("sent_by_user_id"),
  senderEmail: varchar("sender_email", { length: 320 }),
  providerMessageId: varchar("provider_message_id", { length: 512 }),
  sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
  deliveryErrorCode: varchar("delivery_error_code", { length: 80 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "communications_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "communications_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "communications_updater_fk", columns: [table.organizationId, table.updatedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "communications_approver_fk", columns: [table.organizationId, table.approvedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "communications_sender_fk", columns: [table.organizationId, table.sentByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("communications_org_id_uq").on(table.organizationId, table.id),
  unique("communications_idempotency_uq").on(table.organizationId, table.idempotencyKey),
  index("communications_project_created_idx").on(table.organizationId, table.projectId, table.createdAt),
  index("communications_application_created_idx").on(table.organizationId, table.applicationId, table.createdAt),
  index("communications_project_status_idx").on(table.organizationId, table.projectId, table.status, table.updatedAt),
  check("communications_recipient_ck", sql`${table.recipientEmail} = lower(trim(${table.recipientEmail})) AND ${table.recipientEmail} ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'`),
  check("communications_subject_ck", sql`length(trim(${table.subject})) > 0`),
  check("communications_body_ck", sql`length(trim(${table.body})) > 0`),
  check("communications_approval_ck", sql`(${table.status} = 'draft' and ${table.approvedByUserId} is null and ${table.approvedAt} is null and ${table.approvedContentHash} is null and ${table.idempotencyKey} is null) or (${table.status} <> 'draft' and ${table.approvedByUserId} is not null and ${table.approvedAt} is not null and ${table.approvedContentHash} ~ '^[a-f0-9]{64}$' and ${table.idempotencyKey} is not null)`),
  check("communications_delivery_ck", sql`(${table.status} = 'draft' and ${table.sentAt} is null and ${table.deliveryErrorCode} is null and ${table.sentByUserId} is null) or (${table.status} = 'sending' and ${table.sentAt} is null and ${table.deliveryErrorCode} is null and ${table.sentByUserId} is null and ${table.deliveryProvider} is not null) or (${table.status} = 'sent' and ${table.sentAt} is not null and ${table.senderEmail} is not null and ${table.sentByUserId} is not null and ${table.deliveryErrorCode} is null) or (${table.status} = 'simulated' and ${table.sentAt} is null and ${table.senderEmail} is null and ${table.sentByUserId} is null and ${table.deliveryProvider} = 'local_test' and ${table.deliveryErrorCode} is null) or (${table.status} = 'failed' and ${table.sentAt} is null and ${table.deliveryErrorCode} is not null and ${table.sentByUserId} is null and ${table.deliveryProvider} is not null)`),
]);

export type Communication = typeof communications.$inferSelect;
