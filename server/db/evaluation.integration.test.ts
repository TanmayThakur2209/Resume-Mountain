import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { ApiError } from "../lib/api-error.ts";
import { EvaluationService } from "../services/evaluations.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { organizations } from "./schema/organizations.ts";
import { users } from "./schema/users.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { candidates } from "./schema/candidates.ts";
import { applications } from "./schema/applications.ts";
import { applicationAnswers, applicationProfileSnapshots, applicationQuestions } from "./schema/application-data.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns, evaluationRubricVersions } from "./schema/evaluations.ts";
import { ProjectService } from "../services/projects.ts";

const databaseUrl = process.env.DATABASE_URL;
after(async () => closeDatabasePool());
function postgresErrorCode(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const direct = "code" in error ? error.code : undefined;
  const cause = "cause" in error && error.cause && typeof error.cause === "object" && "code" in error.cause ? error.cause.code : undefined;
  return direct === code || cause === code;
}

test("evaluation rubrics, explicit idempotent batches and immutable runs preserve tenant/application snapshots", {
  skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  const client = initializeDatabase(parseDatabaseConfig());
  const rollback = new Error("rollback evaluation fixture");
  await assert.rejects(client.db.transaction(async (tx) => {
    const db = tx as unknown as ReturnType<typeof import("./client.ts").getDatabase>;
    const tenantId = randomUUID(); const ownerId = randomUUID(); const outsiderId = randomUUID();
    const candidateId = randomUUID(); const appId = randomUUID(); const profileId = randomUUID();
    const candidateId2 = randomUUID(); const appId2 = randomUUID(); const profileId2 = randomUUID();
    const idempotencyKey = randomUUID();
    const ownerEmail = `eval-${ownerId}@example.test`; const outsiderEmail = `eval-${outsiderId}@example.test`;
    await tx.insert(organizations).values({ id: tenantId, name: "Evaluation fixture", slug: `rm-eval-${tenantId}` });
    await tx.insert(users).values([{ id: ownerId, email: ownerEmail, displayName: "Eval Owner" }, { id: outsiderId, email: outsiderEmail, displayName: "Non-member" }]);
    await tx.insert(organizationMemberships).values({ organizationId: tenantId, userId: ownerId, role: "owner", status: "active" });
    const owner: AuthSession = { sessionId: randomUUID(), user: { userId: ownerId, tenantId, email: ownerEmail, displayName: "Eval Owner", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
    const outsider: AuthSession = { sessionId: randomUUID(), user: { userId: outsiderId, tenantId, email: outsiderEmail, displayName: "Non-member", role: "manager" }, createdAt: Date.now(), expiresAt: Date.now() + 60_000 };
    const projects = new ProjectService(db);
    const project = await projects.create(owner, { name: "Evaluation fixture role", recruitmentMode: "private" });
    const project2 = await projects.create(owner, { name: "Different project", recruitmentMode: "private" });
    const questionId = randomUUID(); const laterQuestionId = randomUUID();
    await tx.insert(applicationQuestions).values([
      { id: questionId, organizationId: tenantId, projectId: project.id, questionText: "First question", questionType: "long_text", required: false, displayOrder: 0 },
      { id: laterQuestionId, organizationId: tenantId, projectId: project.id, questionText: "Second question", questionType: "long_text", required: false, displayOrder: 1 },
    ]);
    await tx.insert(candidates).values([{ id: candidateId, organizationId: tenantId, fullName: "Synthetic candidate" }, { id: candidateId2, organizationId: tenantId, fullName: "Second synthetic candidate" }]);
    await tx.insert(applications).values([{ id: appId, organizationId: tenantId, projectId: project.id, candidateId, source: "private_upload" }, { id: appId2, organizationId: tenantId, projectId: project.id, candidateId: candidateId2, source: "public_application" }]);
    const answerId = randomUUID(); const laterAnswerId = randomUUID();
    await tx.insert(applicationAnswers).values([
      { id: laterAnswerId, organizationId: tenantId, projectId: project.id, applicationId: appId, questionId: laterQuestionId, questionTextSnapshot: "Second question", questionTypeSnapshot: "long_text", answerValue: "Second answer", createdAt: new Date("2026-01-01T00:00:00Z") },
      { id: answerId, organizationId: tenantId, projectId: project.id, applicationId: appId, questionId, questionTextSnapshot: "First question", questionTypeSnapshot: "long_text", answerValue: "First answer", createdAt: new Date("2026-01-02T00:00:00Z") },
    ]);
    const profile = { schemaVersion: 2, personalProfessional: {}, education: [], experience: [], skills: [], projects: [], certifications: [], additional: {}, uncertainty: [], missingInformation: [], inferences: [], processing: { jobId: randomUUID(), pipelineVersion: "test", modelId: null, promptVersion: "test", createdAt: new Date().toISOString() } };
    await tx.insert(applicationProfileSnapshots).values([{ id: profileId, organizationId: tenantId, applicationId: appId, version: 1, profileData: profile, createdByUserId: ownerId }, { id: profileId2, organizationId: tenantId, applicationId: appId2, version: 1, profileData: profile, createdByUserId: ownerId }]);
    const service = new EvaluationService(db);
    const criterionId = randomUUID();
    const rubricInput = { criteria: [{ id: criterionId, name: "Role skill", description: "Evidence of required role skill", weight: 100, qualification: "required" }], instructions: "Only assess source evidence." };
    const savedRubric = await service.saveRubric(owner, project.id, rubricInput);
    await service.saveRubric(owner, project2.id, rubricInput);
    assert.equal(savedRubric.version, 1);
    await assert.rejects(service.startBatch(outsider, project.id, { applicationIds: [appId], idempotencyKey }), (error: unknown) => error instanceof ApiError && error.status === 403, "a tenant manager without project membership cannot start evaluation");
    await assert.rejects(service.startBatch(owner, project2.id, { applicationIds: [appId], idempotencyKey }), (error: unknown) => error instanceof ApiError && error.status === 404, "applications cannot be selected from another project");
    const first = await service.startBatch(owner, project.id, { applicationIds: [appId], idempotencyKey });
    const replay = await service.startBatch(owner, project.id, { applicationIds: [appId], idempotencyKey });
    assert.equal(first.id, replay.id);
    assert.equal(replay.reused, true);
    await assert.rejects(service.startBatch(owner, project.id, { applicationIds: [appId2], idempotencyKey }), (error: unknown) => error instanceof ApiError && error.status === 409, "an idempotency key cannot change its selected application set");
    const rerun = await service.startBatch(owner, project.id, { applicationIds: [appId], idempotencyKey: randomUUID() });
    assert.notEqual(rerun.id, first.id, "an explicit re-evaluation creates a distinct batch");
    const batch = (await tx.select().from(evaluationBatches).where(eq(evaluationBatches.id, first.id)))[0]!;
    const item = (await tx.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.batchId, batch.id)))[0]!;
    const rerunItem = (await tx.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.batchId, rerun.id)))[0]!;
    assert.equal(item.profileSnapshotId, profileId);
    assert.deepEqual(item.answerSnapshot, [
      { answerId, questionId, questionText: "First question", questionType: "long_text", answerValue: "First answer" },
      { answerId: laterAnswerId, questionId: laterQuestionId, questionText: "Second question", questionType: "long_text", answerValue: "Second answer" },
    ], "questionnaire answer snapshots follow the project's display order, not answer insertion order");
    assert.deepEqual(rerunItem.answerSnapshot, item.answerSnapshot, "re-evaluation snapshots the same application-scoped answers");
    const otherAppBatch = await service.startBatch(owner, project.id, { applicationIds: [appId2], idempotencyKey: randomUUID() });
    const [otherAppItem] = await tx.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.batchId, otherAppBatch.id));
    assert.deepEqual(otherAppItem?.answerSnapshot, [], "answers from one application never enter another application's evaluation snapshot");
    await assert.rejects(tx.transaction(async (savepoint) => { await savepoint.update(evaluationBatches).set({ rubricSnapshot: { criteria: [] } }).where(eq(evaluationBatches.id, batch.id)); }), (error: unknown) => postgresErrorCode(error, "55000"), "a batch rubric snapshot cannot be rewritten");
    await assert.rejects(tx.transaction(async (savepoint) => { await savepoint.update(evaluationBatchItems).set({ answerSnapshot: [] }).where(eq(evaluationBatchItems.id, item.id)); }), (error: unknown) => postgresErrorCode(error, "55000"), "an evaluation's questionnaire answer snapshot cannot be rewritten");
    const [run] = await tx.insert(evaluationRuns).values({ organizationId: tenantId, projectId: project.id, batchId: batch.id, batchItemId: item.id, applicationId: appId, profileSnapshotId: profileId, profileVersion: 1, rubricVersion: savedRubric.version, previousRunId: null, projectConfigurationSnapshot: batch.projectConfigurationSnapshot, rubricSnapshot: batch.rubricSnapshot, result: { calculatedScore: null, assessedWeight: 0, unassessedWeight: 100 }, modelId: batch.modelId, promptVersion: batch.promptVersion, scoringVersion: batch.scoringVersion }).returning();
    await tx.insert(evaluationRuns).values({ organizationId: tenantId, projectId: project.id, batchId: rerun.id, batchItemId: rerunItem.id, applicationId: appId, profileSnapshotId: profileId, profileVersion: 1, rubricVersion: savedRubric.version, previousRunId: run!.id, projectConfigurationSnapshot: batch.projectConfigurationSnapshot, rubricSnapshot: batch.rubricSnapshot, result: { calculatedScore: null, assessedWeight: 0, unassessedWeight: 100 }, modelId: batch.modelId, promptVersion: batch.promptVersion, scoringVersion: batch.scoringVersion });
    const history = await service.applicationHistory(owner, appId);
    assert.equal(history.length, 2);
    assert.ok(history.some((record) => record.previousRunId === run!.id), "a re-evaluation links to the prior immutable run");
    await assert.rejects(tx.transaction(async (savepoint) => { await savepoint.update(evaluationRuns).set({ result: { calculatedScore: 100 } }).where(eq(evaluationRuns.id, run!.id)); }), (error: unknown) => postgresErrorCode(error, "55000"), "evaluation result records cannot be changed");
    const rubricRow = (await tx.select().from(evaluationRubricVersions).where(eq(evaluationRubricVersions.version, savedRubric.version)))[0]!;
    await assert.rejects(tx.transaction(async (savepoint) => { await savepoint.update(evaluationRubricVersions).set({ rubric: { criteria: [] } }).where(eq(evaluationRubricVersions.id, rubricRow.id)); }), (error: unknown) => postgresErrorCode(error, "55000"), "rubric versions cannot be rewritten");
    const retryBatch = await service.startBatch(owner, project.id, { applicationIds: [appId], idempotencyKey: randomUUID() });
    const retryItem = (await tx.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.batchId, retryBatch.id)))[0]!;
    await tx.update(evaluationBatchItems).set({ status: "retryable_failure", lastErrorCode: "ai_unavailable", lastErrorMessage: "safe failure" }).where(eq(evaluationBatchItems.id, retryItem.id));
    const retried = await service.retryBatch(owner, retryBatch.id);
    assert.equal(retried.retryCount, 1);
    const [resetItem] = await tx.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.id, retryItem.id));
    assert.equal(resetItem?.status, "queued");
    throw rollback;
  }), (error: unknown) => error === rollback);
});
