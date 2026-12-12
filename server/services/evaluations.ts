import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, max } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { candidates } from "../db/schema/candidates.ts";
import { applicationAnswers, applicationProfileSnapshots, applicationQuestions } from "../db/schema/application-data.ts";
import { projectConfigurationVersions } from "../db/schema/project-configurations.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns, evaluationRubricVersions } from "../db/schema/evaluations.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { projectConfigurationSchema } from "../../shared/schemas/recruitment.ts";
import { evaluationAnswerSnapshotSchema, evaluationRubricSchema, startEvaluationBatchSchema, type EvaluationAnswerSnapshot } from "../../shared/schemas/evaluation.ts";
import { storedResumeProfileSchema } from "../../shared/schemas/resume-profile.ts";
import { resolveAIModelConfig } from "../../agent/lib/ai-config.ts";

const MODEL = resolveAIModelConfig().modelId;
const PROMPT = "job-evidence-assessment-v2";
const SCORING = "weighted-evidence-v1";

export class EvaluationService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly authorization: AuthorizationService;
  constructor(database = getDatabase()) {
    this.database = database;
    this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database));
  }

  async rubric(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const [row] = await this.database.select().from(evaluationRubricVersions)
      .where(and(eq(evaluationRubricVersions.organizationId, session.user.tenantId), eq(evaluationRubricVersions.projectId, projectId)))
      .orderBy(desc(evaluationRubricVersions.version)).limit(1);
    return row ? { version: row.version, rubric: evaluationRubricSchema.parse(row.rubric), updatedAt: row.createdAt.toISOString() } : { version: null, rubric: null, updatedAt: null };
  }

  async saveRubric(session: AuthSession, projectId: string, raw: unknown) {
    await this.authorization.requireProjectAccess(session, projectId, "manage");
    const rubric = evaluationRubricSchema.parse(raw);
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select({ id: recruitmentProjects.id }).from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
      const [current] = await tx.select({ value: max(evaluationRubricVersions.version) }).from(evaluationRubricVersions).where(and(eq(evaluationRubricVersions.organizationId, session.user.tenantId), eq(evaluationRubricVersions.projectId, projectId)));
      const [saved] = await tx.insert(evaluationRubricVersions).values({ organizationId: session.user.tenantId, projectId, version: Number(current?.value ?? 0) + 1, rubric, createdByUserId: session.user.userId }).returning();
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "evaluation.rubric_version_created", resourceType: "evaluation_rubric_version", resourceId: saved!.id, metadata: { projectId, version: saved!.version } });
      return { version: saved!.version, rubric, updatedAt: saved!.createdAt.toISOString() };
    });
  }

  async candidates(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const rows = await this.database.select({ id: applications.id, appliedAt: applications.appliedAt, status: applications.status, candidateName: candidates.fullName, profileId: applicationProfileSnapshots.id, profileVersion: applicationProfileSnapshots.version, profileCreatedAt: applicationProfileSnapshots.createdAt })
      .from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId))).leftJoin(applicationProfileSnapshots, and(eq(applicationProfileSnapshots.organizationId, applications.organizationId), eq(applicationProfileSnapshots.applicationId, applications.id)))
      .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, projectId), isNull(applications.deletedAt)))
      .orderBy(asc(applications.appliedAt), desc(applicationProfileSnapshots.version));
    const seen = new Set<string>();
    const latest = rows.filter((row) => { if (seen.has(row.id)) return false; seen.add(row.id); return true; });
    return latest.map((row) => ({ applicationId: row.id, candidateName: row.candidateName ?? "Candidate", status: row.status, profileVersion: row.profileVersion, appliedAt: row.appliedAt.toISOString(), ready: Boolean(row.profileId) }));
  }

  async startBatch(session: AuthSession, projectId: string, raw: unknown) {
    await this.authorization.requireProjectAccess(session, projectId, "evaluate");
    const input = startEvaluationBatchSchema.parse(raw);
    const normalizedIds = [...input.applicationIds].sort();
    const requestHash = createHash("sha256").update(JSON.stringify(normalizedIds)).digest("hex");
    return this.database.transaction(async (tx) => {
      const [existing] = await tx.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.projectId, projectId), eq(evaluationBatches.idempotencyKey, input.idempotencyKey))).limit(1);
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ApiError(409, "idempotency_conflict", "This batch key was already used for a different selection.");
        return { id: existing.id, status: existing.status, selectedCount: existing.selectedCount, reused: true };
      }
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
      const [configVersion] = await tx.select().from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, session.user.tenantId), eq(projectConfigurationVersions.projectId, projectId))).orderBy(desc(projectConfigurationVersions.version)).limit(1);
      const [rubricVersion] = await tx.select().from(evaluationRubricVersions).where(and(eq(evaluationRubricVersions.organizationId, session.user.tenantId), eq(evaluationRubricVersions.projectId, projectId))).orderBy(desc(evaluationRubricVersions.version)).limit(1);
      if (!configVersion || !rubricVersion) throw new ApiError(409, "evaluation_configuration_required", "Save the job configuration and evaluation rubric before starting a batch.");
      const projectConfiguration = projectConfigurationSchema.parse(configVersion.configuration);
      const rubric = evaluationRubricSchema.parse(rubricVersion.rubric);
      const appRows = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, projectId), inArray(applications.id, input.applicationIds), isNull(applications.deletedAt))).for("update");
      if (appRows.length !== input.applicationIds.length) throw new ApiError(404, "application_not_found", "One or more selected applications were not found in this project.");
      const profileRows = await tx.select().from(applicationProfileSnapshots).where(and(eq(applicationProfileSnapshots.organizationId, session.user.tenantId), inArray(applicationProfileSnapshots.applicationId, input.applicationIds))).orderBy(asc(applicationProfileSnapshots.applicationId), desc(applicationProfileSnapshots.version));
      const profiles = new Map<string, typeof profileRows[number]>();
      for (const row of profileRows) if (!profiles.has(row.applicationId)) profiles.set(row.applicationId, row);
      if (profiles.size !== input.applicationIds.length) throw new ApiError(409, "profile_required", "Every selected application must have a completed profile snapshot before evaluation.");
      for (const profile of profiles.values()) storedResumeProfileSchema.parse(profile.profileData);
      const answerRows = await tx.select({
        answerId: applicationAnswers.id,
        applicationId: applicationAnswers.applicationId,
        questionId: applicationAnswers.questionId,
        questionText: applicationAnswers.questionTextSnapshot,
        questionType: applicationAnswers.questionTypeSnapshot,
        answerValue: applicationAnswers.answerValue,
        displayOrder: applicationQuestions.displayOrder,
      }).from(applicationAnswers).innerJoin(applicationQuestions, and(
        eq(applicationQuestions.organizationId, applicationAnswers.organizationId),
        eq(applicationQuestions.projectId, applicationAnswers.projectId),
        eq(applicationQuestions.id, applicationAnswers.questionId),
      )).where(and(
        eq(applicationAnswers.organizationId, session.user.tenantId),
        inArray(applicationAnswers.applicationId, input.applicationIds),
      )).orderBy(asc(applicationAnswers.applicationId), asc(applicationQuestions.displayOrder), asc(applicationAnswers.createdAt), asc(applicationAnswers.id));
      const answersByApplication = new Map<string, EvaluationAnswerSnapshot[]>();
      for (const row of answerRows) {
        const { applicationId, displayOrder: _displayOrder, ...answerData } = row;
        const snapshot = evaluationAnswerSnapshotSchema.parse(answerData);
        const answers = answersByApplication.get(applicationId) ?? [];
        answers.push(snapshot);
        answersByApplication.set(applicationId, answers);
      }
      const [inserted] = await tx.insert(evaluationBatches).values({
        organizationId: session.user.tenantId, projectId, requestedByUserId: session.user.userId,
        idempotencyKey: input.idempotencyKey, requestHash, projectConfigurationVersion: configVersion.version,
        projectConfigurationSnapshot: projectConfiguration, rubricVersion: rubricVersion.version,
        rubricSnapshot: rubric, selectedCount: input.applicationIds.length, modelId: MODEL,
        promptVersion: PROMPT, scoringVersion: SCORING,
      }).onConflictDoNothing().returning();
      if (!inserted) {
        const [conflict] = await tx.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.projectId, projectId), eq(evaluationBatches.idempotencyKey, input.idempotencyKey))).limit(1);
        if (!conflict || conflict.requestHash !== requestHash) throw new ApiError(409, "idempotency_conflict", "This batch key was already used for a different selection.");
        return { id: conflict.id, status: conflict.status, selectedCount: conflict.selectedCount, reused: true };
      }
      await tx.insert(evaluationBatchItems).values(input.applicationIds.map((applicationId) => {
        const profile = profiles.get(applicationId)!;
        return { organizationId: session.user.tenantId, projectId, batchId: inserted!.id, applicationId, profileSnapshotId: profile.id, profileVersion: profile.version, answerSnapshot: answersByApplication.get(applicationId) ?? [] };
      }));
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "evaluation.batch_started", resourceType: "evaluation_batch", resourceId: inserted!.id, metadata: { projectId, selectedCount: input.applicationIds.length, rubricVersion: rubricVersion.version } });
      return { id: inserted!.id, status: inserted!.status, selectedCount: inserted!.selectedCount, reused: false };
    });
  }

  async listBatches(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const batches = await this.database.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.projectId, projectId))).orderBy(desc(evaluationBatches.createdAt)).limit(100);
    return Promise.all(batches.map(async (batch) => {
      const items = await this.database.select({ status: evaluationBatchItems.status }).from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, session.user.tenantId), eq(evaluationBatchItems.batchId, batch.id)));
      return { id: batch.id, status: batch.status, selectedCount: batch.selectedCount, rubricVersion: batch.rubricVersion, createdAt: batch.createdAt.toISOString(), completedAt: batch.completedAt?.toISOString() ?? null, progress: { completed: items.filter((item) => item.status === "completed").length, failed: items.filter((item) => item.status === "failed" || item.status === "retryable_failure").length } };
    }));
  }

  async batch(session: AuthSession, batchId: string) {
    const [batch] = await this.database.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.id, batchId))).limit(1);
    if (!batch) throw new ApiError(404, "evaluation_batch_not_found", "The evaluation batch was not found.");
    await this.authorization.requireProjectAccess(session, batch.projectId, "view");
    const items = await this.database.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, session.user.tenantId), eq(evaluationBatchItems.batchId, batchId))).orderBy(asc(evaluationBatchItems.createdAt));
    const runs = await this.database.select().from(evaluationRuns).where(and(eq(evaluationRuns.organizationId, session.user.tenantId), eq(evaluationRuns.batchId, batchId))).orderBy(asc(evaluationRuns.createdAt));
    return { id: batch.id, projectId: batch.projectId, status: batch.status, selectedCount: batch.selectedCount, rubricVersion: batch.rubricVersion, projectConfigurationVersion: batch.projectConfigurationVersion, createdAt: batch.createdAt.toISOString(), completedAt: batch.completedAt?.toISOString() ?? null, progress: { completed: items.filter((item) => item.status === "completed").length, failed: items.filter((item) => item.status === "failed" || item.status === "retryable_failure").length }, items: items.map((item) => ({ id: item.id, applicationId: item.applicationId, profileVersion: item.profileVersion, status: item.status, attemptCount: item.attemptCount, errorCode: item.lastErrorCode })), runs: runs.map((run) => ({ id: run.id, applicationId: run.applicationId, profileSnapshotId: run.profileSnapshotId, profileVersion: run.profileVersion, previousRunId: run.previousRunId, result: run.result, rubricSnapshot: run.rubricSnapshot, projectConfigurationSnapshot: run.projectConfigurationSnapshot, createdAt: run.createdAt.toISOString() })) };
  }

  async applicationHistory(session: AuthSession, applicationId: string) {
    const [app] = await this.database.select({ projectId: applications.projectId }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!app) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.authorization.requireProjectAccess(session, app.projectId, "view");
    const runs = await this.database.select().from(evaluationRuns).where(and(eq(evaluationRuns.organizationId, session.user.tenantId), eq(evaluationRuns.applicationId, applicationId))).orderBy(desc(evaluationRuns.createdAt)).limit(50);
    return runs.map((run) => ({ id: run.id, batchId: run.batchId, applicationId: run.applicationId, profileSnapshotId: run.profileSnapshotId, profileVersion: run.profileVersion, previousRunId: run.previousRunId, result: run.result, rubricSnapshot: run.rubricSnapshot, projectConfigurationSnapshot: run.projectConfigurationSnapshot, createdAt: run.createdAt.toISOString() }));
  }

  async retryBatch(session: AuthSession, batchId: string) {
    const [batch] = await this.database.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.id, batchId))).limit(1);
    if (!batch) throw new ApiError(404, "evaluation_batch_not_found", "The evaluation batch was not found.");
    await this.authorization.requireProjectAccess(session, batch.projectId, "evaluate");
    return this.database.transaction(async (tx) => {
      const retryable = await tx.select({ id: evaluationBatchItems.id }).from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, session.user.tenantId), eq(evaluationBatchItems.batchId, batch.id), inArray(evaluationBatchItems.status, ["failed", "retryable_failure"]), inArray(evaluationBatchItems.lastErrorCode, ["ai_unavailable", "ai_failed", "processing_timeout", "unknown"])));
      if (!retryable.length) throw new ApiError(409, "evaluation_batch_not_retryable", "This batch has no failed items available to retry.");
      await tx.update(evaluationBatchItems).set({ status: "queued", attemptCount: 0, availableAt: new Date(), leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, lastErrorMessage: null, updatedAt: new Date() }).where(inArray(evaluationBatchItems.id, retryable.map((item) => item.id)));
      await tx.update(evaluationBatches).set({ status: "queued", completedAt: null, updatedAt: new Date() }).where(and(eq(evaluationBatches.organizationId, session.user.tenantId), eq(evaluationBatches.id, batch.id)));
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "evaluation.batch_retried", resourceType: "evaluation_batch", resourceId: batch.id, metadata: { projectId: batch.projectId, retryCount: retryable.length } });
      return { id: batch.id, status: "queued", retryCount: retryable.length };
    });
  }
}
