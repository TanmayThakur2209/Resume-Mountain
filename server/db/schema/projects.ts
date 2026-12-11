import { relations, sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgEnum, pgTable, timestamp, unique, uniqueIndex, uuid, varchar, text } from "drizzle-orm/pg-core";
import { organizations } from "./organizations.ts";
import { organizationMemberships } from "./memberships.ts";

export const recruitmentMode = pgEnum("recruitment_mode", ["public", "private"]);
export const recruitmentProjectStatus = pgEnum("recruitment_project_status", ["draft", "active", "on_hold", "closed", "archived"]);

export const recruitmentProjects = pgTable("recruitment_projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  recruitmentMode: recruitmentMode("recruitment_mode").notNull(),
  status: recruitmentProjectStatus("status").notNull().default("draft"),
  statusBeforeArchive: recruitmentProjectStatus("status_before_archive"),
  publicId: uuid("public_id"),
  configuration: jsonb("configuration").$type<Record<string, unknown>>().notNull().default({}),
  publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  createdByUserId: uuid("created_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "recruitment_projects_organization_fk",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({
    name: "recruitment_projects_creator_membership_fk",
    columns: [table.organizationId, table.createdByUserId],
    foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId],
  }).onDelete("restrict").onUpdate("restrict"),
  unique("recruitment_projects_org_id_uq").on(table.organizationId, table.id),
  uniqueIndex("recruitment_projects_public_id_uq").on(table.publicId),
  index("recruitment_projects_org_status_idx").on(table.organizationId, table.status),
  index("recruitment_projects_org_created_idx").on(table.organizationId, table.createdAt),
  check("recruitment_projects_name_nonempty_ck", sql`length(trim(${table.name})) > 0`),
]);

export const recruitmentProjectRelations = relations(recruitmentProjects, ({ one }) => ({
  organization: one(organizations, {
    fields: [recruitmentProjects.organizationId],
    references: [organizations.id],
  }),
}));

export type RecruitmentProject = typeof recruitmentProjects.$inferSelect;
export type NewRecruitmentProject = typeof recruitmentProjects.$inferInsert;
