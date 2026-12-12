import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { applications } from "./applications.ts";
import { applicationProfileSnapshots } from "./application-data.ts";
import { organizationMemberships } from "./memberships.ts";
import { projectConfigurationVersions } from "./project-configurations.ts";
import { recruitmentProjects } from "./projects.ts";
import type { EvaluationAnswerSnapshot } from "../../../shared/schemas/evaluation.ts";

export const evaluationBatchStatus = pgEnum("evaluation_batch_status", ["queued", "running", "completed", "partially_completed", "failed", "cancelled"]);
export const evaluationItemStatus = pgEnum("evaluation_item_status", ["queued", "processing", "retryable_failure", "completed", "failed", "cancelled"]);

export const evaluationRubricVersions = pgTable("evaluation_rubric_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  version: integer("version").notNull(),
  rubric: jsonb("rubric").$type<Record<string, unknown>>().notNull(),
  createdByUserId: uuid("created_by_user_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "evaluation_rubric_project_fk", columns: [table.organizationId, table.projectId], foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_rubric_creator_fk", columns: [table.organizationId, table.createdByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  unique("evaluation_rubric_version_uq").on(table.organizationId, table.projectId, table.version),
  unique("evaluation_rubric_id_uq").on(table.organizationId, table.projectId, table.id),
  index("evaluation_rubric_project_idx").on(table.organizationId, table.projectId, table.version),
  check("evaluation_rubric_version_ck", sql`${table.version} > 0`),
]);

export const evaluationBatches = pgTable("evaluation_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  requestedByUserId: uuid("requested_by_user_id").notNull(),
  idempotencyKey: uuid("idempotency_key").notNull(),
  requestHash: varchar("request_hash", { length: 64 }).notNull(),
  projectConfigurationVersion: integer("project_configuration_version").notNull(),
  projectConfigurationSnapshot: jsonb("project_configuration_snapshot").$type<Record<string, unknown>>().notNull(),
  rubricVersion: integer("rubric_version").notNull(),
  rubricSnapshot: jsonb("rubric_snapshot").$type<Record<string, unknown>>().notNull(),
  status: evaluationBatchStatus("status").notNull().default("queued"),
  selectedCount: integer("selected_count").notNull(),
  modelId: varchar("model_id", { length: 120 }).notNull(),
  promptVersion: varchar("prompt_version", { length: 120 }).notNull(),
  scoringVersion: varchar("scoring_version", { length: 120 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "evaluation_batches_project_fk", columns: [table.organizationId, table.projectId], foreignColumns: [recruitmentProjects.organizationId, recruitmentProjects.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_batches_requester_fk", columns: [table.organizationId, table.requestedByUserId], foreignColumns: [organizationMemberships.organizationId, organizationMemberships.userId] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_batches_config_fk", columns: [table.organizationId, table.projectId, table.projectConfigurationVersion], foreignColumns: [projectConfigurationVersions.organizationId, projectConfigurationVersions.projectId, projectConfigurationVersions.version] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_batches_rubric_fk", columns: [table.organizationId, table.projectId, table.rubricVersion], foreignColumns: [evaluationRubricVersions.organizationId, evaluationRubricVersions.projectId, evaluationRubricVersions.version] }).onDelete("restrict").onUpdate("restrict"),
  unique("evaluation_batches_org_id_uq").on(table.organizationId, table.id),
  unique("evaluation_batches_project_id_uq").on(table.organizationId, table.projectId, table.id),
  unique("evaluation_batches_idempotency_uq").on(table.organizationId, table.projectId, table.idempotencyKey),
  index("evaluation_batches_queue_idx").on(table.status, table.createdAt),
  index("evaluation_batches_project_idx").on(table.organizationId, table.projectId, table.createdAt),
  check("evaluation_batches_selected_count_ck", sql`${table.selectedCount} between 1 and 100`),
  check("evaluation_batches_request_hash_ck", sql`${table.requestHash} ~ '^[a-f0-9]{64}$'`),
]);

export const evaluationBatchItems = pgTable("evaluation_batch_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  batchId: uuid("batch_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  profileSnapshotId: uuid("profile_snapshot_id").notNull(),
  profileVersion: integer("profile_version").notNull(),
  answerSnapshot: jsonb("answer_snapshot").$type<EvaluationAnswerSnapshot[]>().notNull().default([]),
  status: evaluationItemStatus("status").notNull().default("queued"),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  availableAt: timestamp("available_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  leaseOwner: uuid("lease_owner"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true, mode: "date" }),
  lastErrorCode: varchar("last_error_code", { length: 64 }),
  lastErrorMessage: varchar("last_error_message", { length: 500 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "evaluation_batch_items_batch_fk", columns: [table.organizationId, table.projectId, table.batchId], foreignColumns: [evaluationBatches.organizationId, evaluationBatches.projectId, evaluationBatches.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_batch_items_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_batch_items_profile_fk", columns: [table.organizationId, table.applicationId, table.profileSnapshotId], foreignColumns: [applicationProfileSnapshots.organizationId, applicationProfileSnapshots.applicationId, applicationProfileSnapshots.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("evaluation_batch_items_org_id_uq").on(table.organizationId, table.id),
  unique("evaluation_batch_items_batch_application_uq").on(table.organizationId, table.batchId, table.applicationId),
  unique("evaluation_batch_items_composite_uq").on(table.organizationId, table.projectId, table.batchId, table.applicationId, table.id),
  index("evaluation_batch_items_claim_idx").on(table.status, table.availableAt, table.createdAt),
  index("evaluation_batch_items_batch_idx").on(table.organizationId, table.batchId, table.status),
  index("evaluation_batch_items_error_idx").on(table.organizationId, table.batchId, table.status, table.lastErrorCode),
  check("evaluation_batch_items_profile_version_ck", sql`${table.profileVersion} > 0`),
  check("evaluation_batch_items_attempts_ck", sql`${table.attemptCount} >= 0 and ${table.maxAttempts} between 1 and 10`),
]);

export const evaluationRuns = pgTable("evaluation_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  projectId: uuid("project_id").notNull(),
  batchId: uuid("batch_id").notNull(),
  batchItemId: uuid("batch_item_id").notNull(),
  applicationId: uuid("application_id").notNull(),
  profileSnapshotId: uuid("profile_snapshot_id").notNull(),
  profileVersion: integer("profile_version").notNull(),
  rubricVersion: integer("rubric_version").notNull(),
  previousRunId: uuid("previous_run_id"),
  projectConfigurationSnapshot: jsonb("project_configuration_snapshot").$type<Record<string, unknown>>().notNull(),
  rubricSnapshot: jsonb("rubric_snapshot").$type<Record<string, unknown>>().notNull(),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  modelId: varchar("model_id", { length: 120 }).notNull(),
  promptVersion: varchar("prompt_version", { length: 120 }).notNull(),
  scoringVersion: varchar("scoring_version", { length: 120 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ name: "evaluation_runs_batch_fk", columns: [table.organizationId, table.projectId, table.batchId], foreignColumns: [evaluationBatches.organizationId, evaluationBatches.projectId, evaluationBatches.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_runs_item_fk", columns: [table.organizationId, table.projectId, table.batchId, table.applicationId, table.batchItemId], foreignColumns: [evaluationBatchItems.organizationId, evaluationBatchItems.projectId, evaluationBatchItems.batchId, evaluationBatchItems.applicationId, evaluationBatchItems.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_runs_application_fk", columns: [table.organizationId, table.projectId, table.applicationId], foreignColumns: [applications.organizationId, applications.projectId, applications.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_runs_profile_fk", columns: [table.organizationId, table.applicationId, table.profileSnapshotId], foreignColumns: [applicationProfileSnapshots.organizationId, applicationProfileSnapshots.applicationId, applicationProfileSnapshots.id] }).onDelete("restrict").onUpdate("restrict"),
  foreignKey({ name: "evaluation_runs_previous_fk", columns: [table.organizationId, table.applicationId, table.previousRunId], foreignColumns: [table.organizationId, table.applicationId, table.id] }).onDelete("restrict").onUpdate("restrict"),
  unique("evaluation_runs_org_app_id_uq").on(table.organizationId, table.applicationId, table.id),
  unique("evaluation_runs_batch_application_uq").on(table.organizationId, table.batchId, table.applicationId),
  index("evaluation_runs_application_history_idx").on(table.organizationId, table.applicationId, table.createdAt),
  check("evaluation_runs_profile_version_ck", sql`${table.profileVersion} > 0`),
  check("evaluation_runs_previous_not_self_ck", sql`${table.previousRunId} is null or ${table.previousRunId} <> ${table.id}`),
]);
