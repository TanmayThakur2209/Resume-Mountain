import { relations } from "drizzle-orm";
import { foreignKey, index, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { organizations } from "./organizations.ts";

export const candidates = pgTable("candidates", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  fullName: varchar("full_name", { length: 200 }),
  email: varchar("email", { length: 320 }),
  normalizedEmail: varchar("normalized_email", { length: 320 }),
  phone: varchar("phone", { length: 40 }),
  normalizedPhone: varchar("normalized_phone", { length: 40 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: "candidates_organization_fk",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("restrict").onUpdate("restrict"),
  unique("candidates_org_id_uq").on(table.organizationId, table.id),
  index("candidates_org_created_idx").on(table.organizationId, table.createdAt),
  index("candidates_org_email_idx").on(table.organizationId, table.normalizedEmail),
  index("candidates_org_phone_idx").on(table.organizationId, table.normalizedPhone),
]);

export const candidateRelations = relations(candidates, ({ one }) => ({
  organization: one(organizations, {
    fields: [candidates.organizationId],
    references: [organizations.id],
  }),
}));

export type Candidate = typeof candidates.$inferSelect;
export type NewCandidate = typeof candidates.$inferInsert;
