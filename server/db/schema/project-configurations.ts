import { sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgTable, timestamp, unique, uuid, integer } from "drizzle-orm/pg-core";
import { organizationMemberships } from "./memberships.ts";
import { organizations } from "./organizations.ts";
import { recruitmentProjects } from "./projects.ts";

export const projectConfigurationVersions = pgTable("project_configuration_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  version: integer("version").notNull(),
  configuration: jsonb("configuration").$type<Record<string, unknown>>().notNull(),
  questions: jsonb("questions").$type<Array<Record<string, unknown>>>().notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "project_config_versions_project_fk", columns: [table.organizationId, table.projectId], foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "project_config_versions_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "project_config_versions_org_fk", columns: [table.organizationId], foreignColumns: [organizations.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("project_config_versions_org_project_version_uq").on(table.organizationId, table.projectId, table.version),
  unique("project_config_versions_org_project_id_uq").on(table.organizationId, table.projectId, table.id),
  index("project_config_versions_project_idx").on(table.organizationId, table.projectId, table.version),
  check("project_config_versions_version_ck", sql`${table.version} > 0`),
]);

export type ProjectConfigurationVersion = typeof projectConfigurationVersions.$inferSelect;
