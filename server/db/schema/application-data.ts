import { relations, sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid, varchar, integer } from "drizzle-orm/pg-core";
import { applications } from "./applications.ts";
import { organizations } from "./organizations.ts";
import { recruitmentProjects } from "./projects.ts";
import { organizationMemberships } from "./memberships.ts";

export const applicationDocumentType = pgEnum("application_document_type", ["resume", "cover_letter", "supporting_document"]);
export const applicationQuestionType = pgEnum("application_question_type", ["short_text", "long_text", "single_choice", "multiple_choice", "boolean"]);
export const documentProcessingStatus = pgEnum("document_processing_status", ["queued", "processing", "partially_completed", "completed", "retryable_failure", "failed", "cancelled"]);
export const documentProcessingStage = pgEnum("document_processing_stage", ["queued", "validating", "extracting_text", "detecting_scanned_pages", "performing_ocr", "normalizing", "extracting_profile", "validating_evidence", "completed"]);
export const documentProcessingPageStatus = pgEnum("document_processing_page_status", ["digital_text", "ocr_text", "no_text", "failed"]);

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

export const documentProcessingJobs = pgTable("document_processing_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  documentId: uuid("document_id").notNull(),
  requestedByUserId: uuid("requested_by_user_id"),
  idempotencyKey: varchar("idempotency_key", { length: 200 }).notNull(),
  pipelineVersion: varchar("pipeline_version", { length: 64 }).notNull(),
  status: documentProcessingStatus("status").notNull().default("queued"),
  stage: documentProcessingStage("stage").notNull().default("queued"),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  availableAt: timestamp("available_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  leaseOwner: uuid("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true, mode: "date" }),
  lastErrorCode: varchar("last_error_code", { length: 64 }),
  lastErrorMessage: varchar("last_error_message", { length: 500 }),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "document_processing_jobs_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "document_processing_jobs_document_fk", columns: [table.organizationId, table.applicationId, table.documentId], foreignColumns: [applicationDocuments.organizationId, applicationDocuments.applicationId, applicationDocuments.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "document_processing_jobs_requester_fk", columns: [table.organizationId, table.requestedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("document_processing_jobs_org_id_uq").on(table.organizationId, table.id),
  unique("document_processing_jobs_idempotency_uq").on(table.organizationId, table.idempotencyKey),
  unique("document_processing_jobs_org_app_id_uq").on(table.organizationId, table.applicationId, table.id),
  index("document_processing_jobs_queue_idx").on(table.status, table.availableAt, table.createdAt),
  index("document_processing_jobs_app_idx").on(table.organizationId, table.applicationId, table.createdAt),
  index("document_processing_jobs_doc_idx").on(table.organizationId, table.applicationId, table.documentId, table.createdAt),
  check("document_processing_jobs_attempts_ck", sql`${table.attemptCount} >= 0 and ${table.maxAttempts} between 1 and 10`),
  check("document_processing_jobs_lease_ck", sql`(${table.leaseOwner} is null) = (${table.leaseExpiresAt} is null)`),
]);

export const documentProcessingPages = pgTable("document_processing_pages", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  documentId: uuid("document_id").notNull(),
  processingJobId: uuid("processing_job_id").notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  pageNumber: integer("page_number").notNull(),
  status: documentProcessingPageStatus("status").notNull(),
  extractionMethod: varchar("extraction_method", { length: 16 }),
  originalText: text("original_text").notNull().default(""),
  normalizedText: text("normalized_text").notNull().default(""),
  confidence: integer("confidence"),
  errorCode: varchar("error_code", { length: 64 }),
  errorMessage: varchar("error_message", { length: 500 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "document_processing_pages_job_fk", columns: [table.organizationId, table.applicationId, table.processingJobId], foreignColumns: [documentProcessingJobs.organizationId, documentProcessingJobs.applicationId, documentProcessingJobs.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "document_processing_pages_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "document_processing_pages_document_fk", columns: [table.organizationId, table.applicationId, table.documentId], foreignColumns: [applicationDocuments.organizationId, applicationDocuments.applicationId, applicationDocuments.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("document_processing_pages_id_uq").on(table.organizationId, table.id),
  unique("document_processing_pages_attempt_page_uq").on(table.organizationId, table.processingJobId, table.attemptNumber, table.pageNumber),
  index("document_processing_pages_job_idx").on(table.organizationId, table.processingJobId, table.attemptNumber, table.pageNumber),
  check("document_processing_pages_numbers_ck", sql`${table.attemptNumber} > 0 and ${table.pageNumber} > 0`),
  check("document_processing_pages_method_ck", sql`(${table.status} = 'digital_text' and ${table.extractionMethod} = 'pdf_text') or (${table.status} = 'ocr_text' and ${table.extractionMethod} = 'ocr') or (${table.status} in ('no_text', 'failed') and (${table.extractionMethod} is null or ${table.extractionMethod} in ('pdf_text', 'ocr')))`),
  check("document_processing_pages_confidence_ck", sql`${table.confidence} is null or ${table.confidence} between 0 and 100`),
]);

export const applicationProfileSnapshots = pgTable("application_profile_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  version: integer("version").notNull(),
  profileData: jsonb("profile_data").$type<Record<string, unknown>>().notNull(),
  processingJobId: uuid("processing_job_id"),
  pipelineVersion: varchar("pipeline_version", { length: 64 }),
  modelId: varchar("model_id", { length: 200 }),
  promptVersion: varchar("prompt_version", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  createdByUserId: uuid("created_by_user_id"),
}, (table) => [
  foreignKey({ name: "application_profile_snapshots_application_fk", columns: [table.organizationId, table.applicationId], foreignColumns: [applications.organizationId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_profile_snapshots_processing_job_fk", columns: [table.organizationId, table.applicationId, table.processingJobId], foreignColumns: [documentProcessingJobs.organizationId, documentProcessingJobs.applicationId, documentProcessingJobs.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "application_profile_snapshots_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("application_profile_snapshots_org_app_id_uq").on(table.organizationId, table.applicationId, table.id),
  unique("application_profile_snapshots_version_uq").on(table.organizationId, table.applicationId, table.version),
  index("application_profile_snapshots_app_idx").on(table.organizationId, table.applicationId, table.version),
  uniqueIndex("application_profile_snapshots_job_uq").on(table.organizationId, table.applicationId, table.processingJobId).where(sql`${table.processingJobId} is not null`),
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
