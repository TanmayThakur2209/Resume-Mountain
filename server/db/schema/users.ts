import { sql } from "drizzle-orm";
import { check, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const userStatus = pgEnum("user_status", ["active", "suspended", "disabled"]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  displayName: varchar("display_name", { length: 200 }).notNull(),
  status: userStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("users_email_normalized_uq").on(sql`lower(${table.email})`),
  check("users_email_normalized_ck", sql`${table.email} = lower(${table.email})`),
  check("users_email_nonempty_ck", sql`length(trim(${table.email})) > 0`),
  check("users_display_name_nonempty_ck", sql`length(trim(${table.displayName})) > 0`),
]);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
