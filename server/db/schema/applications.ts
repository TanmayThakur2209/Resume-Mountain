import { relations } from "drizzle-orm";
import { check, foreignKey, index, integer, pgEnum, pgTable, timestamp, unique, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { candidates } from "./candidates.ts";
import { recruitmentProjects } from "./projects.ts";
import { projectConfigurationVersions } from "./project-configurations.ts";

export const applicationStatus = pgEnum("application_status", [
  "received",
  "in_review",
  "shortlisted",
  "interviewing",
  "offered",
  "hired",
  "rejected",
  "withdrawn",
]);
export const applicationSource = pgEnum("application_source", ["public_application", "private_upload", "manager_added"]);

export const applications = pgTable("applications", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  candidateId: uuid("candidate_id").notNull(),
  publicReference: uuid("public_reference").defaultRandom().notNull(),
  configurationVersion: integer("configuration_version"),
  idempotencyKey: varchar("idempotency_key", { length: 128 }),
  requestChecksum: varchar("request_checksum", { length: 64 }),
  status: applicationStatus("status").notNull().default("received"),
  source: applicationSource("source").notNull(),
  sourceInformation: varchar("source_information", { length: 300 }),
  appliedAt: timestamp("applied_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
}, (table) => [
  foreignKey({
    name: "applications_project_tenant_fk",
    columns: [table.organizationId, table.projectId],
    foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({
    name: "applications_candidate_tenant_fk",
    columns: [table.organizationId, table.candidateId],
    foreignColumns: [candidates.organizationId, candidates.id],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "applications_configuration_version_fk", columns: [table.organizationId, table.projectId, table.configurationVersion], foreignColumns: [projectConfigurationVersions.organizationId, projectConfigurationVersions.projectId, projectConfigurationVersions.version] }).onDelete("restrict").onUpdate("restrict"),
  uniqueIndex("applications_org_project_candidate_uq").on(table.organizationId, table.projectId, table.candidateId),
  unique("applications_org_id_uq").on(table.organizationId, table.id),
  unique("applications_org_project_id_uq").on(table.organizationId, table.projectId, table.id),
  unique("applications_public_reference_uq").on(table.publicReference),
  uniqueIndex("applications_idempotency_uq").on(table.organizationId, table.projectId, table.idempotencyKey),
  index("applications_org_status_applied_idx").on(table.organizationId, table.status, table.appliedAt),
  index("applications_project_status_applied_idx").on(table.organizationId, table.projectId, table.status, table.appliedAt),
  index("applications_candidate_idx").on(table.organizationId, table.candidateId),
  check("applications_idempotency_pair_ck", sql`(${table.idempotencyKey} is null and ${table.requestChecksum} is null) or (${table.idempotencyKey} is not null and ${table.requestChecksum} ~ '^[a-f0-9]{64}$')`),
]);

export const applicationRelations = relations(applications, ({ one }) => ({
  candidate: one(candidates, {
    fields: [applications.organizationId, applications.candidateId],
    references: [candidates.organizationId, candidates.id],
  }),
  project: one(recruitmentProjects, {
    fields: [applications.organizationId, applications.projectId],
    references: [recruitmentProjects.organizationId, recruitmentProjects.id],
  }),
}));

export type Application = typeof applications.$inferSelect;
export type NewApplication = typeof applications.$inferInsert;
