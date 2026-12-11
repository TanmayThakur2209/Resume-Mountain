import { relations, sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid, varchar, integer } from "drizzle-orm/pg-core";
import { applications } from "./applications.ts";
import { organizations } from "./organizations.ts";
import { recruitmentProjects } from "./projects.ts";
import { organizationMemberships } from "./memberships.ts";

export const applicationDocumentType = pgEnum("application_document_type", ["resume", "cover_letter", "supporting_document"]);
export const applicationQuestionType = pgEnum("application_question_type", ["short_text", "long_text", "single_choice", "multiple_choice", "boolean"]);

export const applicationDocuments = pgTable("application_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  documentType: applicationDocumentType("document_type").notNull(),
  originalFilename: varchar("original_filename", { length: 255 }).notNull(),
  storageKey: varchar("storage_key", { length: 36 }).notNull(),
  mimeType: varchar("mime_type", { length: 127 }).notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  sha256Checksum: varchar("sha256_checksum", { length: 64 }).notNull(),
  uploadedByUserId: uuid("uploaded_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_documents_application_fk", columns: [table.organizationId, table.applicationId], foreignColumns: [applications.organizationId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_documents_uploader_fk", columns: [table.organizationId, table.uploadedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_documents_org_id_uq").on(table.organizationId, table.id),
  unique("application_documents_org_application_id_uq").on(table.organizationId, table.applicationId, table.id),
  unique("application_documents_storage_key_uq").on(table.storageKey),
  index("application_documents_application_idx").on(table.organizationId, table.applicationId, table.createdAt),
  check("application_documents_filename_nonempty_ck", sql`length(trim(${table.originalFilename})) > 0`),
  check("application_documents_pdf_only_ck", sql`${table.mimeType} = 'application/pdf'`),
  check("application_documents_size_positive_ck", sql`${table.fileSizeBytes} > 0`),
  check("application_documents_sha256_ck", sql`${table.sha256Checksum} ~ '^[a-f0-9]{64}$'`),
]);

export const applicationQuestions = pgTable("application_questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  questionText: text("question_text").notNull(),
  questionType: applicationQuestionType("question_type").notNull(),
  required: boolean("required").notNull().default(false),
  displayOrder: integer("display_order").notNull(),
  options: jsonb("options").$type<Array<{ value: string; label: string }> | null>(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
}, (table) => [
  foreignKey({ name: "application_questions_project_fk", columns: [table.organizationId, table.projectId], foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_questions_org_project_id_uq").on(table.organizationId, table.projectId, table.id),
  unique("application_questions_order_uq").on(table.organizationId, table.projectId, table.displayOrder),
  index("application_questions_project_idx").on(table.organizationId, table.projectId, table.displayOrder),
  check("application_questions_text_nonempty_ck", sql`length(trim(${table.questionText})) > 0`),
  check("application_questions_order_nonnegative_ck", sql`${table.displayOrder} >= 0`),
  check("application_questions_options_ck", sql`(${table.questionType} in ('single_choice', 'multiple_choice') and ${table.options} is not null) or (${table.questionType} in ('short_text', 'long_text', 'boolean') and ${table.options} is null)`),
]);

export const applicationAnswers = pgTable("application_answers", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  questionId: uuid("question_id").notNull(),
  questionTextSnapshot: text("question_text_snapshot").notNull(),
  questionTypeSnapshot: applicationQuestionType("question_type_snapshot").notNull(),
  answerValue: jsonb("answer_value").$type<string | string[] | boolean>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "application_answers_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_answers_question_fk", columns: [table.organizationId, table.projectId, table.questionId], foreignColumns: [applicationQuestions.organizationId, applicationQuestions.projectId, applicationQuestions.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_answers_org_id_uq").on(table.organizationId, table.id),
  unique("application_answers_once_uq").on(table.organizationId, table.applicationId, table.questionId),
  index("application_answers_application_idx").on(table.organizationId, table.applicationId),
  check("application_answers_question_snapshot_nonempty_ck", sql`length(trim(${table.questionTextSnapshot})) > 0`),
]);

export const applicationProfileSnapshots = pgTable("application_profile_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  version: integer("version").notNull(),
  profileData: jsonb("profile_data").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  createdByUserId: uuid("created_by_user_id"),
}, (table) => [
  foreignKey({ name: "application_profile_snapshots_application_fk", columns: [table.organizationId, table.applicationId], foreignColumns: [applications.organizationId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_profile_snapshots_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_profile_snapshots_org_app_id_uq").on(table.organizationId, table.applicationId, table.id),
  unique("application_profile_snapshots_version_uq").on(table.organizationId, table.applicationId, table.version),
  index("application_profile_snapshots_app_idx").on(table.organizationId, table.applicationId, table.version),
  check("application_profile_snapshots_version_positive_ck", sql`${table.version} > 0`),
]);

export const applicationProfileSnapshotDocuments = pgTable("application_profile_snapshot_documents", {
  organizationId: uuid("organization_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  snapshotId: uuid("snapshot_id").notNull(),
  documentId: uuid("document_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "profile_snapshot_documents_snapshot_fk", columns: [table.organizationId, table.applicationId, table.snapshotId], foreignColumns: [applicationProfileSnapshots.organizationId, applicationProfileSnapshots.applicationId, applicationProfileSnapshots.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "profile_snapshot_documents_document_fk", columns: [table.organizationId, table.applicationId, table.documentId], foreignColumns: [applicationDocuments.organizationId, applicationDocuments.applicationId, applicationDocuments.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("profile_snapshot_documents_pair_uq").on(table.organizationId, table.snapshotId, table.documentId),
  index("profile_snapshot_documents_document_idx").on(table.organizationId, table.applicationId, table.documentId),
]);

export const applicationDocumentRelations = relations(applicationDocuments, ({ one }) => ({ application: one(applications, { fields: [applicationDocuments.organizationId, applicationDocuments.applicationId], references: [applications.organizationId, applications.id] }) }));
export const applicationQuestionRelations = relations(applicationQuestions, ({ one }) => ({ project: one(recruitmentProjects, { fields: [applicationQuestions.organizationId, applicationQuestions.projectId], references: [recruitmentProjects.organizationId, recruitmentProjects.id] }) }));
export const applicationAnswerRelations = relations(applicationAnswers, ({ one }) => ({ application: one(applications, { fields: [applicationAnswers.organizationId, applicationAnswers.projectId, applicationAnswers.applicationId], references: [applications.organizationId, applications.projectId, applications.id] }), question: one(applicationQuestions, { fields: [applicationAnswers.organizationId, applicationAnswers.projectId, applicationAnswers.questionId], references: [applicationQuestions.organizationId, applicationQuestions.projectId, applicationQuestions.id] }) }));

export type ApplicationDocument = typeof applicationDocuments.$inferSelect;
export type NewApplicationDocument = typeof applicationDocuments.$inferInsert;
export type ApplicationQuestion = typeof applicationQuestions.$inferSelect;
export type NewApplicationQuestion = typeof applicationQuestions.$inferInsert;
export type ApplicationAnswer = typeof applicationAnswers.$inferSelect;
export type NewApplicationAnswer = typeof applicationAnswers.$inferInsert;
export type ApplicationProfileSnapshot = typeof applicationProfileSnapshots.$inferSelect;
export type NewApplicationProfileSnapshot = typeof applicationProfileSnapshots.$inferInsert;
