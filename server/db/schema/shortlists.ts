import { boolean, check, foreignKey, index, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { applications } from "./applications.ts";
import { organizationMemberships } from "./memberships.ts";

export const applicationShortlists = pgTable("application_shortlists", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  addedByUserId: uuid("added_by_user_id").notNull(),
  addedAt: timestamp("added_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  removedByUserId: uuid("removed_by_user_id"),
  removedAt: timestamp("removed_at", { withTimezone: true, mode: "date" }),
}, (table) => [
  foreignKey({ name: "application_shortlists_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_shortlists_added_by_fk", columns: [table.organizationId, table.addedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_shortlists_removed_by_fk", columns: [table.organizationId, table.removedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_shortlists_org_id_uq").on(table.organizationId, table.id),
  unique("application_shortlists_application_uq").on(table.organizationId, table.applicationId),
  index("application_shortlists_project_active_idx").on(table.organizationId, table.projectId, table.isActive, table.addedAt),
  check("application_shortlists_active_state_ck", sql`(${table.isActive} and ${table.removedByUserId} is null and ${table.removedAt} is null) or (not ${table.isActive} and ${table.removedByUserId} is not null and ${table.removedAt} is not null)`),
]);
