import { relations, sql } from "drizzle-orm";
import { check, foreignKey, index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizationMemberships } from "./memberships.ts";
import { recruitmentProjects } from "./projects.ts";

export const projectMembershipRole = pgEnum("project_membership_role", ["project_manager", "reviewer", "viewer"]);
export const projectMembershipStatus = pgEnum("project_membership_status", ["invited", "active", "suspended", "removed"]);

export const projectMemberships = pgTable("project_memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: projectMembershipRole("role").notNull(),
  status: projectMembershipStatus("status").notNull().default("invited"),
  assignedByUserId: uuid("assigned_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "project_memberships_project_fk",
    columns: [table.organizationId, table.projectId],
    foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({
    name: "project_memberships_org_member_fk",
    columns: [table.organizationId, table.userId],
    foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({
    name: "project_memberships_assigned_by_member_fk",
    columns: [table.organizationId, table.assignedByUserId],
    foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId],
  }).onDelete("restrict").onUpdate("restrict"),
  uniqueIndex("project_memberships_org_project_user_uq").on(table.organizationId, table.projectId, table.userId),
  index("project_memberships_org_project_status_idx").on(table.organizationId, table.projectId, table.status),
  index("project_memberships_org_user_idx").on(table.organizationId, table.userId),
  check("project_memberships_role_ck", sql`${table.role} in ('project_manager', 'reviewer', 'viewer')`),
]);

export const projectMembershipRelations = relations(projectMemberships, ({ one }) => ({
  project: one(recruitmentProjects, {
    fields: [projectMemberships.organizationId, projectMemberships.projectId],
    references: [recruitmentProjects.organizationId, recruitmentProjects.id],
  }),
  organizationMembership: one(organizationMemberships, {
    fields: [projectMemberships.organizationId, projectMemberships.userId],
    references: [organizationMemberships.organizationId, organizationMemberships.userId],
  }),
}));

export type ProjectMembership = typeof projectMemberships.$inferSelect;
export type NewProjectMembership = typeof projectMemberships.$inferInsert;
