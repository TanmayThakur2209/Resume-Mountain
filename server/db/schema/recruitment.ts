import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { applicationStatus, applications } from "./applications.ts";
import { candidates } from "./candidates.ts";
import { organizationMemberships } from "./memberships.ts";
import { recruitmentProjects } from "./projects.ts";

export const importSessionStatus = pgEnum("import_session_status", ["open", "cancelling", "confirmed", "cancelled"]);
export const importRecordStatus = pgEnum("import_record_status", ["uploaded", "imported", "discarded"]);
export const duplicateSuggestionStatus = pgEnum("duplicate_suggestion_status", ["suggested", "confirmed", "dismissed"]);
export const duplicateSignal = pgEnum("duplicate_signal", ["email", "phone"]);
export const statusHistoryActorType = pgEnum("status_history_actor_type", ["user", "system"]);

export const applicationImportSessions = pgTable("application_import_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  status: importSessionStatus("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_import_sessions_project_fk", columns: [table.organizationId, table.projectId], foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_import_sessions_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_import_sessions_org_id_uq").on(table.organizationId, table.id),
  unique("application_import_sessions_org_project_id_uq").on(table.organizationId, table.projectId, table.id),
  index("application_import_sessions_project_idx").on(table.organizationId, table.projectId, table.createdAt),
]);

export const applicationImportRecords = pgTable("application_import_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  importSessionId: uuid("import_session_id").notNull(),
  uploadKey: varchar("upload_key", { length: 128 }).notNull(),
  originalFilename: varchar("original_filename", { length: 255 }).notNull(),
  storageKey: varchar("storage_key", { length: 36 }).notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  sha256Checksum: varchar("sha256_checksum", { length: 64 }).notNull(),
  candidateName: varchar("candidate_name", { length: 200 }),
  candidateEmail: varchar("candidate_email", { length: 320 }),
  normalizedEmail: varchar("normalized_email", { length: 320 }),
  candidatePhone: varchar("candidate_phone", { length: 40 }),
  normalizedPhone: varchar("normalized_phone", { length: 40 }),
  sourceInformation: varchar("source_information", { length: 300 }),
  managerNotes: text("manager_notes"),
  existingCandidateId: uuid("existing_candidate_id"),
  applicationId: uuid("application_id"),
  status: importRecordStatus("status").notNull().default("uploaded"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_import_records_session_fk", columns: [table.organizationId, table.projectId, table.importSessionId], foreignColumns: [applicationImportSessions.organizationId, applicationImportSessions.projectId, applicationImportSessions.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_import_records_candidate_fk", columns: [table.organizationId, table.existingCandidateId], foreignColumns: [candidates.organizationId, candidates.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_import_records_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_import_records_upload_key_uq").on(table.organizationId, table.importSessionId, table.uploadKey),
  unique("application_import_records_org_id_uq").on(table.organizationId, table.id),
  unique("application_import_records_session_id_uq").on(table.organizationId, table.importSessionId, table.id),
  index("application_import_records_session_idx").on(table.organizationId, table.importSessionId, table.status),
  check("application_import_records_sha256_ck", sql`${table.sha256Checksum} ~ '^[a-f0-9]{64}$'`),
  check("application_import_records_size_ck", sql`${table.fileSizeBytes} > 0`),
]);

export const applicationStatusHistory = pgTable("application_status_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  fromStatus: applicationStatus("from_status"),
  toStatus: applicationStatus("to_status").notNull(),
  actorType: statusHistoryActorType("actor_type").notNull(),
  actorUserId: uuid("actor_user_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_status_history_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_status_history_actor_fk", columns: [table.organizationId, table.actorUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_status_history_org_id_uq").on(table.organizationId, table.id),
  index("application_status_history_application_idx").on(table.organizationId, table.applicationId, table.occurredAt),
  check("application_status_history_actor_ck", sql`(${table.actorType} = 'system' and ${table.actorUserId} is null) or (${table.actorType} = 'user' and ${table.actorUserId} is not null)`),
]);

export const applicationNotes = pgTable("application_notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  authorUserId: uuid("author_user_id").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_notes_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_notes_author_fk", columns: [table.organizationId, table.authorUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_notes_org_id_uq").on(table.organizationId, table.id),
  unique("application_notes_org_project_application_id_uq").on(table.organizationId, table.projectId, table.applicationId, table.id),
  index("application_notes_application_idx").on(table.organizationId, table.applicationId, table.createdAt),
  check("application_notes_body_nonempty_ck", sql`length(trim(${table.body})) > 0`),
]);

export const applicationNoteRevisions = pgTable("application_note_revisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  noteId: uuid("note_id").notNull(),
  previousBody: text("previous_body").notNull(),
  editedByUserId: uuid("edited_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_note_revisions_note_fk", columns: [table.organizationId, table.projectId, table.applicationId, table.noteId], foreignColumns: [applicationNotes.organizationId, applicationNotes.projectId, applicationNotes.applicationId, applicationNotes.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_note_revisions_editor_fk", columns: [table.organizationId, table.editedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  index("application_note_revisions_note_idx").on(table.organizationId, table.noteId, table.createdAt),
]);

export const candidateDuplicateSuggestions = pgTable("candidate_duplicate_suggestions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  candidateId: uuid("candidate_id").notNull(),
  possibleCandidateId: uuid("possible_candidate_id").notNull(),
  signal: duplicateSignal("signal").notNull(),
  status: duplicateSuggestionStatus("status").notNull().default("suggested"),
  reviewedByUserId: uuid("reviewed_by_user_id"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "candidate_duplicates_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "candidate_duplicates_candidate_fk", columns: [table.organizationId, table.candidateId], foreignColumns: [candidates.organizationId, candidates.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "candidate_duplicates_possible_candidate_fk", columns: [table.organizationId, table.possibleCandidateId], foreignColumns: [candidates.organizationId, candidates.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "candidate_duplicates_reviewer_fk", columns: [table.organizationId, table.reviewedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("candidate_duplicates_pair_signal_uq").on(table.organizationId, table.applicationId, table.candidateId, table.possibleCandidateId, table.signal),
  unique("candidate_duplicates_org_id_uq").on(table.organizationId, table.id),
  index("candidate_duplicates_project_status_idx").on(table.organizationId, table.projectId, table.status, table.createdAt),
  check("candidate_duplicates_distinct_ck", sql`${table.candidateId} <> ${table.possibleCandidateId}`),
  check("candidate_duplicates_review_ck", sql`(${table.status} = 'suggested' and ${table.reviewedByUserId} is null and ${table.reviewedAt} is null) or (${table.status} <> 'suggested' and ${table.reviewedByUserId} is not null and ${table.reviewedAt} is not null)`),
]);
