import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { and, eq } from "drizzle-orm";
import { ApiError } from "../lib/api-error.ts";
import type { AuthSession } from "../auth/types.ts";
import { ApplicationService } from "../services/applications.ts";
import { CommunicationService } from "../services/communications.ts";
import { DocumentProcessingService } from "../services/document-processing.ts";
import { EvaluationService } from "../services/evaluations.ts";
import { InterviewService } from "../services/interviews.ts";
import { ProjectService } from "../services/projects.ts";
import { ShortlistService } from "../services/shortlists.ts";
import { LocalTestEmailDeliveryProvider } from "../communications/delivery-provider.ts";
import { LocalFileStorage } from "../storage/local-storage.ts";
import { closeDatabasePool, getDatabase, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { applicationProfileSnapshots, documentProcessingJobs } from "./schema/application-data.ts";
import { applications } from "./schema/applications.ts";
import { candidates } from "./schema/candidates.ts";
import { evaluationBatchItems, evaluationBatches, evaluationRuns, evaluationRubricVersions } from "./schema/evaluations.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { auditEvents } from "./schema/persistence.ts";
import { organizations } from "./schema/organizations.ts";
import { users } from "./schema/users.ts";

const databaseUrl = process.env.DATABASE_URL;

test("soft deletion is authorized, idempotent, hides downstream records, cancels work and preserves history", {
  skip: databaseUrl ? false : "requires PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  initializeDatabase(parseDatabaseConfig());
  const db = getDatabase();
  const root = await mkdtemp(join(tmpdir(), "resume-mountain-delete-"));
  const storage = new LocalFileStorage({ root, maxDocumentSizeBytes: 1024 * 1024 });
  const rollback = new Error("rollback deletion fixture");
  const pdf = Buffer.from("%PDF-1.4\nResume Mountain deletion fixture\n%%EOF").toString("base64");
  try {
    await assert.rejects(db.transaction(async tx => {
      const fixtureDb = tx as unknown as ReturnType<typeof getDatabase>;
      const projects = new ProjectService(fixtureDb);
      const apps = new ApplicationService(storage, fixtureDb);
      const processing = new DocumentProcessingService(fixtureDb);
      const evaluations = new EvaluationService(fixtureDb);
      const shortlists = new ShortlistService(fixtureDb);
      const interviews = new InterviewService(fixtureDb);
      const communications = new CommunicationService(new LocalTestEmailDeliveryProvider(), fixtureDb);
      const tenantId = randomUUID(); const userId = randomUUID(); const otherTenantId = randomUUID(); const otherUserId = randomUUID();
      const email = `delete-${userId}@example.test`; const otherEmail = `delete-other-${otherUserId}@example.test`;
      await tx.insert(organizations).values([{ id: tenantId, name: "Deletion Tenant", slug: `rm-delete-${tenantId}` }, { id: otherTenantId, name: "Other Deletion Tenant", slug: `rm-delete-${otherTenantId}` }]);
      await tx.insert(users).values([{ id: userId, email, displayName: "Deletion Manager" }, { id: otherUserId, email: otherEmail, displayName: "Other Manager" }]);
      await tx.insert(organizationMemberships).values([{ organizationId: tenantId, userId, role: "owner", status: "active" }, { organizationId: otherTenantId, userId: otherUserId, role: "owner", status: "active" }]);
      const session: AuthSession = { sessionId: randomUUID(), user: { userId, tenantId, email, displayName: "Deletion Manager", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60000 };
      const otherSession: AuthSession = { sessionId: randomUUID(), user: { userId: otherUserId, tenantId: otherTenantId, email: otherEmail, displayName: "Other Manager", role: "owner" }, createdAt: Date.now(), expiresAt: Date.now() + 60000 };

      const applicationProject = await projects.create(session, { name: "Application deletion", recruitmentMode: "public" });
      await projects.update(session, applicationProject.id, { configuration: { ...applicationProject.configuration, jobDescription: "Build reliable software." } });
      await projects.setStatus(session, applicationProject.id, { status: "active" });
      const job = await projects.publicJob(applicationProject.publicId!);
      const submitted = await apps.submitPublic(applicationProject.publicId!, { name: "Deleted Candidate", email: "deleted-candidate@example.test", phone: null, configurationVersion: job.configurationVersion, idempotencyKey: randomUUID(), answers: [], resume: { filename: "resume.pdf", mimeType: "application/pdf", base64: pdf } });
      const [application] = await fixtureDb.select().from(applications).where(eq(applications.publicReference, submitted.confirmationReference));
      assert.ok(application);
      const [processingJob] = await fixtureDb.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.organizationId, tenantId), eq(documentProcessingJobs.applicationId, application!.id)));

      const [rubric] = await tx.insert(evaluationRubricVersions).values({ organizationId: tenantId, projectId: applicationProject.id, version: 1, rubric: { criteria: [] }, createdByUserId: userId }).returning();
      const [profile] = await tx.insert(applicationProfileSnapshots).values({ organizationId: tenantId, applicationId: application!.id, version: 1, profileData: {}, processingJobId: processingJob!.id, pipelineVersion: "fixture-v1", promptVersion: "fixture-v1", createdByUserId: userId }).returning();
      const [batch] = await tx.insert(evaluationBatches).values({ organizationId: tenantId, projectId: applicationProject.id, requestedByUserId: userId, idempotencyKey: randomUUID(), requestHash: "a".repeat(64), projectConfigurationVersion: application!.configurationVersion!, projectConfigurationSnapshot: {}, rubricVersion: 1, rubricSnapshot: rubric!.rubric, selectedCount: 1, modelId: "fixture", promptVersion: "fixture", scoringVersion: "fixture" }).returning();
      const [batchItem] = await tx.insert(evaluationBatchItems).values({ organizationId: tenantId, projectId: applicationProject.id, batchId: batch!.id, applicationId: application!.id, profileSnapshotId: profile!.id, profileVersion: 1, status: "queued" }).returning();
      const [run] = await tx.insert(evaluationRuns).values({ organizationId: tenantId, projectId: applicationProject.id, batchId: batch!.id, batchItemId: batchItem!.id, applicationId: application!.id, profileSnapshotId: profile!.id, profileVersion: 1, rubricVersion: 1, projectConfigurationSnapshot: {}, rubricSnapshot: {}, result: { calculatedScore: 73 }, modelId: "fixture", promptVersion: "fixture", scoringVersion: "fixture" }).returning();

      await assert.rejects(apps.delete(otherSession, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404, "cross-tenant application deletion is concealed");
      assert.equal((await apps.delete(session, application!.id)).alreadyDeleted, false);
      assert.equal((await apps.delete(session, application!.id)).alreadyDeleted, true, "repeated deletion is idempotent");
      await assert.rejects(apps.details(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      assert.equal((await apps.list(session, { projectId: applicationProject.id })).total, 0);
      await assert.rejects(processing.list(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      await assert.rejects(shortlists.add(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      await assert.rejects(interviews.listApplication(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      await assert.rejects(communications.listApplication(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      await assert.rejects(evaluations.applicationHistory(session, application!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      assert.equal((await evaluations.candidates(session, applicationProject.id)).length, 0);
      const [retainedRun] = await fixtureDb.select().from(evaluationRuns).where(eq(evaluationRuns.id, run!.id));
      assert.equal(retainedRun?.result && (retainedRun.result as { calculatedScore: number }).calculatedScore, 73, "immutable evaluation run remains persisted");
      const [cancelledItem] = await fixtureDb.select().from(evaluationBatchItems).where(eq(evaluationBatchItems.id, batchItem!.id));
      assert.equal(cancelledItem?.status, "cancelled");
      const [cancelledBatch] = await fixtureDb.select().from(evaluationBatches).where(eq(evaluationBatches.id, batch!.id));
      assert.equal(cancelledBatch?.status, "cancelled");
      const applicationDeleteEvents = await fixtureDb.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.eventType, "application.deleted"), eq(auditEvents.resourceId, application!.id)));
      assert.equal(applicationDeleteEvents.length, 1, "repeated deletion does not duplicate audit events");

      const projectToDelete = await projects.create(session, { name: "Project deletion", recruitmentMode: "public" });
      await projects.update(session, projectToDelete.id, { configuration: { ...projectToDelete.configuration, jobDescription: "Evaluate infrastructure." } });
      await projects.setStatus(session, projectToDelete.id, { status: "active" });
      const activeJob = await projects.publicJob(projectToDelete.publicId!);
      const projectSubmission = await apps.submitPublic(projectToDelete.publicId!, { name: "Project Candidate", email: "project-candidate@example.test", configurationVersion: activeJob.configurationVersion, idempotencyKey: randomUUID(), answers: [], resume: { filename: "project-resume.pdf", mimeType: "application/pdf", base64: pdf } });
      const [projectApplication] = await fixtureDb.select().from(applications).where(eq(applications.publicReference, projectSubmission.confirmationReference));
      await assert.rejects(projects.delete(otherSession, projectToDelete.id), (error: unknown) => error instanceof ApiError && error.status === 404, "cross-tenant project deletion is concealed");
      const result = await projects.delete(session, projectToDelete.id);
      assert.equal(result.deactivatedApplicationCount, 1);
      assert.equal((await projects.delete(session, projectToDelete.id)).alreadyDeleted, true);
      await assert.rejects(projects.publicJob(projectToDelete.publicId!), (error: unknown) => error instanceof ApiError && error.status === 404, "deleted public project intake is disabled");
      assert.equal((await projects.list(session, {})).items.some(project => project.id === projectToDelete.id), false);
      await assert.rejects(apps.details(session, projectApplication!.id), (error: unknown) => error instanceof ApiError && error.status === 404);
      const projectDeleteEvents = await fixtureDb.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.eventType, "project.deleted"), eq(auditEvents.resourceId, projectToDelete.id)));
      assert.equal(projectDeleteEvents.length, 1);
      const cascadeDeleteEvents = await fixtureDb.select().from(auditEvents).where(and(eq(auditEvents.organizationId, tenantId), eq(auditEvents.eventType, "application.deleted"), eq(auditEvents.resourceId, projectApplication!.id)));
      assert.equal(cascadeDeleteEvents.length, 1, "project deletion audits each application it deactivates");
      throw rollback;
    }), error => error === rollback);
  } finally {
    await rm(root, { recursive: true, force: true });
    await closeDatabasePool();
  }
});
