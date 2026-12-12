import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { applicationProfileSnapshots } from "../db/schema/application-data.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns } from "../db/schema/evaluations.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { refreshEvaluationBatchStatus } from "../services/evaluation-batch-state.ts";
import { storedResumeProfileSchema } from "../../shared/schemas/resume-profile.ts";
import { evaluationRubricSchema } from "../../shared/schemas/evaluation.ts";
import { EVALUATION_MODEL_ID, EVALUATION_PROMPT_VERSION, EveEvaluationProvider, type EvaluationProvider } from "./eve-evaluator.ts";
import { collectProfileEvidence, EVALUATION_SCORING_VERSION, validateAndScoreEvaluation } from "./scoring.ts";

const LEASE_MS = 180_000;

export class EvaluationWorker {
  private timer?: NodeJS.Timeout;
  private active = false;
  private stopping = false;
  private readonly provider: EvaluationProvider;
  private readonly pollMs: number;

  constructor(provider: EvaluationProvider = new EveEvaluationProvider(), pollMs = 1_000) {
    this.provider = provider;
    this.pollMs = pollMs;
  }

  start(): void {
    if (this.timer) return;
    this.stopping = false;
    this.timer = setInterval(() => { void this.tick(); }, this.pollMs);
    this.timer.unref();
    void this.tick();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    while (this.active) await new Promise((resolve) => setTimeout(resolve, 10));
  }

  async tick(): Promise<void> {
    if (this.active || this.stopping) return;
    this.active = true;
    try {
      const item = await this.claim();
      if (item) await this.process(item.id, item.leaseOwner!);
    } catch (error) {
      console.error(JSON.stringify({ type: "evaluation_worker_error", error: error instanceof Error ? error.name : "unknown" }));
    } finally { this.active = false; }
  }

  private async claim() {
    const db = getDatabase();
    return db.transaction(async (tx) => {
      const now = new Date();
      const [item] = await tx.select().from(evaluationBatchItems)
        .where(and(or(eq(evaluationBatchItems.status, "queued"), and(eq(evaluationBatchItems.status, "processing"), lt(evaluationBatchItems.leaseExpiresAt, now))), sql`${evaluationBatchItems.availableAt} <= ${now}`))
        .orderBy(asc(evaluationBatchItems.createdAt)).for("update", { skipLocked: true }).limit(1);
      if (!item) return undefined;
      if (item.attemptCount >= item.maxAttempts) {
        await tx.update(evaluationBatchItems).set({ status: "failed", leaseOwner: null, leaseExpiresAt: null, lastErrorCode: "unknown", lastErrorMessage: "Evaluation could not complete. Retry after reviewing provider availability.", updatedAt: now }).where(eq(evaluationBatchItems.id, item.id));
        await insertAuditEvent(tx, { organizationId: item.organizationId, actorType: "system", actorUserId: null, eventType: "evaluation.run_failed", resourceType: "evaluation_batch_item", resourceId: item.id, metadata: { applicationId: item.applicationId, batchId: item.batchId, code: "unknown" } });
        await refreshEvaluationBatchStatus(tx, item.organizationId, item.batchId);
        return undefined;
      }
      const owner = randomUUID();
      const [claimed] = await tx.update(evaluationBatchItems).set({ status: "processing", attemptCount: item.attemptCount + 1, leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), updatedAt: now }).where(eq(evaluationBatchItems.id, item.id)).returning({ id: evaluationBatchItems.id });
      await tx.update(evaluationBatches).set({ status: "running", startedAt: sql`coalesce(${evaluationBatches.startedAt}, now())`, updatedAt: now }).where(and(eq(evaluationBatches.organizationId, item.organizationId), eq(evaluationBatches.id, item.batchId)));
      return claimed ? { id: item.id, leaseOwner: owner } : undefined;
    });
  }

  private async process(itemId: string, owner: string): Promise<void> {
    const db = getDatabase();
    const [item] = await db.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.id, itemId)).limit(1);
    if (!item) return;
    const [batch] = await db.select().from(evaluationBatches).where(and(eq(evaluationBatches.organizationId, item.organizationId), eq(evaluationBatches.id, item.batchId))).limit(1);
    const [profileRow] = await db.select().from(applicationProfileSnapshots).where(and(eq(applicationProfileSnapshots.organizationId, item.organizationId), eq(applicationProfileSnapshots.applicationId, item.applicationId), eq(applicationProfileSnapshots.id, item.profileSnapshotId))).limit(1);
    try {
      if (!batch || !profileRow) throw new Error("profile_missing");
      const [activeApplication] = await db.select({ id: applications.id }).from(applications)
        .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, applications.organizationId), eq(recruitmentProjects.id, applications.projectId)))
        .where(and(eq(applications.organizationId, item.organizationId), eq(applications.projectId, item.projectId), eq(applications.id, item.applicationId), isNull(applications.deletedAt), isNull(recruitmentProjects.deletedAt))).limit(1);
      if (!activeApplication) {
        await db.transaction(async tx => {
          const [locked] = await tx.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, item.organizationId), eq(evaluationBatchItems.id, item.id), eq(evaluationBatchItems.leaseOwner, owner))).for("update").limit(1);
          if (!locked) return;
          await tx.update(evaluationBatchItems).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date() }).where(eq(evaluationBatchItems.id, item.id));
          await refreshEvaluationBatchStatus(tx, item.organizationId, item.batchId);
        });
        return;
      }
      const profile = storedResumeProfileSchema.parse(profileRow.profileData);
      const rubric = evaluationRubricSchema.parse(batch.rubricSnapshot);
      const evidence = collectProfileEvidence(profile, item.answerSnapshot);
      if (!evidence.length) throw new Error("profile_missing");
      const rawOutput = await this.provider.evaluate({ job: batch.projectConfigurationSnapshot, rubric, profile, evidence });
      const result = validateAndScoreEvaluation({ rawOutput, rubric, evidence });
      await db.transaction(async (tx) => {
        const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, item.organizationId), eq(applications.projectId, item.projectId), eq(applications.id, item.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
        if (!activeApplication) {
          await tx.update(evaluationBatchItems).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date() }).where(and(eq(evaluationBatchItems.organizationId, item.organizationId), eq(evaluationBatchItems.id, item.id), eq(evaluationBatchItems.leaseOwner, owner)));
          await refreshEvaluationBatchStatus(tx, item.organizationId, item.batchId);
          return;
        }
        const [locked] = await tx.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, item.organizationId), eq(evaluationBatchItems.id, item.id), eq(evaluationBatchItems.leaseOwner, owner))).for("update").limit(1);
        if (!locked) return;
        const [previous] = await tx.select({ id: evaluationRuns.id }).from(evaluationRuns).where(and(eq(evaluationRuns.organizationId, item.organizationId), eq(evaluationRuns.applicationId, item.applicationId))).orderBy(sql`${evaluationRuns.createdAt} desc`, sql`${evaluationRuns.id} desc`).limit(1);
        const [run] = await tx.insert(evaluationRuns).values({
          organizationId: item.organizationId, projectId: item.projectId, batchId: batch.id, batchItemId: item.id,
          applicationId: item.applicationId, profileSnapshotId: item.profileSnapshotId, profileVersion: item.profileVersion,
          rubricVersion: batch.rubricVersion, previousRunId: previous?.id ?? null,
          projectConfigurationSnapshot: batch.projectConfigurationSnapshot, rubricSnapshot: batch.rubricSnapshot,
          result, modelId: EVALUATION_MODEL_ID, promptVersion: EVALUATION_PROMPT_VERSION, scoringVersion: EVALUATION_SCORING_VERSION,
        }).returning();
        await tx.update(evaluationBatchItems).set({ status: "completed", leaseOwner: null, leaseExpiresAt: null, lastErrorCode: null, lastErrorMessage: null, updatedAt: new Date() }).where(eq(evaluationBatchItems.id, item.id));
        await insertAuditEvent(tx, { organizationId: item.organizationId, actorType: "system", actorUserId: null, eventType: "evaluation.run_completed", resourceType: "evaluation_run", resourceId: run!.id, metadata: { applicationId: item.applicationId, batchId: batch.id, profileVersion: item.profileVersion, scoreCalculated: result.calculatedScore !== null } });
        await refreshEvaluationBatchStatus(tx, item.organizationId, batch.id);
      });
      console.info(JSON.stringify({ type: "evaluation_run_completed", batchId: item.batchId, batchItemId: item.id, applicationId: item.applicationId, tenantId: item.organizationId, profileVersion: item.profileVersion }));
    } catch (error) {
      const code = safeErrorCode(error);
      await db.transaction(async (tx) => {
        const [current] = await tx.select().from(evaluationBatchItems).where(and(eq(evaluationBatchItems.organizationId, item.organizationId), eq(evaluationBatchItems.id, item.id), eq(evaluationBatchItems.leaseOwner, owner))).for("update").limit(1);
        if (!current) return;
        const exhausted = current.attemptCount >= current.maxAttempts;
        await tx.update(evaluationBatchItems).set({ status: exhausted ? "failed" : "retryable_failure", leaseOwner: null, leaseExpiresAt: null, lastErrorCode: code, lastErrorMessage: "Evaluation did not complete. Verify Eve model access, then retry this batch.", updatedAt: new Date() }).where(eq(evaluationBatchItems.id, item.id));
        await insertAuditEvent(tx, { organizationId: item.organizationId, actorType: "system", actorUserId: null, eventType: "evaluation.run_failed", resourceType: "evaluation_batch_item", resourceId: item.id, metadata: { applicationId: item.applicationId, batchId: item.batchId, code } });
        await refreshEvaluationBatchStatus(tx, item.organizationId, item.batchId);
      });
      console.info(JSON.stringify({ type: "evaluation_run_failed", batchId: item.batchId, batchItemId: item.id, applicationId: item.applicationId, tenantId: item.organizationId, code }));
    }
  }

}

function safeErrorCode(error: unknown): "ai_unavailable" | "ai_failed" | "profile_missing" | "profile_invalid" | "evidence_invalid" | "processing_timeout" | "unknown" {
  const name = error instanceof Error ? `${error.name} ${error.message}` : "";
  if (/customer_verification_required|MODEL_CALL_FAILED|ai_unavailable|ECONNREFUSED|fetch failed/i.test(name)) return "ai_unavailable";
  if (/timeout/i.test(name)) return "processing_timeout";
  if (/profile_missing/.test(name)) return "profile_missing";
  if (/ZodError|profile_invalid/.test(name)) return "profile_invalid";
  if (/evidence_invalid|criteria_invalid|criteria_incomplete/.test(name)) return "evidence_invalid";
  if (/evaluation_|ai_failed/.test(name)) return "ai_failed";
  if (error instanceof ZodError) return "profile_invalid";
  return "unknown";
}
