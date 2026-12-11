import { relations, sql } from "drizzle-orm";
import { check, foreignKey, index, pgEnum, pgTable, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations } from "./organizations.ts";
import { users } from "./users.ts";

export const organizationMembershipRole = pgEnum("organization_membership_role", ["owner", "admin", "manager"]);
export const organizationMembershipStatus = pgEnum("organization_membership_status", ["invited", "active", "suspended", "removed"]);

export const organizationMemberships = pgTable("organization_memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: organizationMembershipRole("role").notNull(),
  status: organizationMembershipStatus("status").notNull().default("invited"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "organization_memberships_organization_fk",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({
    name: "organization_memberships_user_fk",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("restrict").onUpdate("restrict"),
  unique("organization_memberships_org_user_uq").on(table.organizationId, table.userId),
  index("organization_memberships_user_idx").on(table.userId),
  index("organization_memberships_org_status_idx").on(table.organizationId, table.status),
  check("organization_memberships_role_ck", sql`${table.role} in ('owner', 'admin', 'manager')`),
]);

export const organizationMembershipRelations = relations(organizationMemberships, ({ one }) => ({
  organization: one(organizations, {
    fields: [organizationMemberships.organizationId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [organizationMemberships.userId],
    references: [users.id],
  }),
}));

export type OrganizationMembership = typeof organizationMemberships.$inferSelect;
export type NewOrganizationMembership = typeof organizationMemberships.$inferInsert;
