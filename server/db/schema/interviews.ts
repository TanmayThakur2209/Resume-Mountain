import { check, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { InterviewFeedback } from "../../../shared/schemas/interviews.ts";
import { applications } from "./applications.ts";
import { organizationMemberships } from "./memberships.ts";

export const interviewType = pgEnum("interview_type", ["video", "onsite", "phone", "other"]);
export const interviewStatus = pgEnum("interview_status", ["scheduled", "completed", "cancelled"]);

export const interviews = pgTable("interviews", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  interviewType: interviewType("interview_type").notNull(),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true, mode: "date" }).notNull(),
  location: text("location"),
  meetingLink: varchar("meeting_link", { length: 1_000 }),
  interviewerName: varchar("interviewer_name", { length: 160 }).notNull(),
  interviewerEmail: varchar("interviewer_email", { length: 320 }),
  instructions: text("instructions"),
  status: interviewStatus("status").notNull().default("scheduled"),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  completedByUserId: uuid("completed_by_user_id"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
  cancelledByUserId: uuid("cancelled_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "interviews_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "interviews_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "interviews_completer_fk", columns: [table.organizationId, table.completedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "interviews_canceller_fk", columns: [table.organizationId, table.cancelledByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("interviews_org_id_uq").on(table.organizationId, table.id),
  unique("interviews_org_project_application_id_uq").on(table.organizationId, table.projectId, table.applicationId, table.id),
  index("interviews_project_schedule_idx").on(table.organizationId, table.projectId, table.status, table.scheduledAt),
  index("interviews_application_schedule_idx").on(table.organizationId, table.applicationId, table.scheduledAt),
  check("interviews_location_ck", sql`${table.location} is not null or ${table.meetingLink} is not null`),
  check("interviews_state_ck", sql`(${table.status} = 'scheduled' and ${table.completedAt} is null and ${table.completedByUserId} is null and ${table.cancelledAt} is null and ${table.cancelledByUserId} is null) or (${table.status} = 'completed' and ${table.completedAt} is not null and ${table.completedByUserId} is not null and ${table.cancelledAt} is null and ${table.cancelledByUserId} is null) or (${table.status} = 'cancelled' and ${table.cancelledAt} is not null and ${table.cancelledByUserId} is not null and ${table.completedAt} is null and ${table.completedByUserId} is null)`),
  check("interviews_interviewer_name_ck", sql`length(trim(${table.interviewerName})) > 0`),
]);

export const interviewFeedbackRevisions = pgTable("interview_feedback_revisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  interviewId: uuid("interview_id").notNull(),
  version: integer("version").notNull(),
  feedback: jsonb("feedback").$type<InterviewFeedback>().notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "interview_feedback_revisions_interview_fk", columns: [table.organizationId, table.projectId, table.applicationId, table.interviewId], foreignColumns: [interviews.organizationId, interviews.projectId, interviews.applicationId, interviews.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "interview_feedback_revisions_author_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("interview_feedback_revisions_org_id_uq").on(table.organizationId, table.id),
  unique("interview_feedback_revisions_interview_version_uq").on(table.organizationId, table.interviewId, table.version),
  index("interview_feedback_revisions_history_idx").on(table.organizationId, table.interviewId, table.version),
  check("interview_feedback_revisions_version_ck", sql`${table.version} > 0`),
]);
