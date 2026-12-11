import { and, desc, eq, isNull } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { applicationDocuments, applicationProfileSnapshots, documentProcessingJobs, documentProcessingPages } from "../db/schema/application-data.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { processingRetrySchema } from "../../shared/schemas/document-processing.ts";
import { processingJobViewSchema } from "../../shared/schemas/document-processing.ts";
import { storedResumeProfileSchema } from "../../shared/schemas/resume-profile.ts";
import { randomUUID } from "node:crypto";

export class DocumentProcessingService {
  private readonly authorization: AuthorizationService;
  private readonly database: ReturnType<typeof getDatabase>;
  constructor(database = getDatabase()) { this.database = database; this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database)); }
  private async application(session: AuthSession, applicationId: string, mode: "view" | "manage") {
    const [app] = await this.database.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!app) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.authorization.requireProjectAccess(session, app.projectId, mode);
    return app;
  }
  async list(session: AuthSession, applicationId: string) {
    await this.application(session, applicationId, "view");
    const jobs = await this.database.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.organizationId, session.user.tenantId), eq(documentProcessingJobs.applicationId, applicationId))).orderBy(desc(documentProcessingJobs.createdAt));
    const profiles = await this.database.select().from(applicationProfileSnapshots).where(and(eq(applicationProfileSnapshots.organizationId, session.user.tenantId), eq(applicationProfileSnapshots.applicationId, applicationId))).orderBy(desc(applicationProfileSnapshots.version));
    const pages = jobs.length ? await this.database.select({ processingJobId: documentProcessingPages.processingJobId, pageNumber: documentProcessingPages.pageNumber, status: documentProcessingPages.status, extractionMethod: documentProcessingPages.extractionMethod, confidence: documentProcessingPages.confidence, errorCode: documentProcessingPages.errorCode }).from(documentProcessingPages).where(and(eq(documentProcessingPages.organizationId, session.user.tenantId), eq(documentProcessingPages.applicationId, applicationId))) : [];
    return jobs.map((job) => processingJobViewSchema.parse({ id: job.id, documentId: job.documentId, status: job.status, stage: job.stage, attemptCount: job.attemptCount, createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(), completedAt: job.completedAt?.toISOString() ?? null, errorCode: job.lastErrorCode, message: job.lastErrorMessage, pages: pages.filter((page) => page.processingJobId === job.id).map((page) => ({ pageNumber: page.pageNumber, status: page.status, method: page.extractionMethod, confidence: page.confidence, errorCode: page.errorCode })), profiles: profiles.filter((p) => p.processingJobId === job.id).map((p) => ({ id: p.id, version: p.version, profile: storedResumeProfileSchema.parse(p.profileData), createdAt: p.createdAt.toISOString() })) }));
  }
  async reprocess(session: AuthSession, applicationId: string, documentId: string) {
    const app = await this.application(session, applicationId, "manage");
    const [doc] = await this.database.select().from(applicationDocuments).where(and(eq(applicationDocuments.organizationId, session.user.tenantId), eq(applicationDocuments.applicationId, applicationId), eq(applicationDocuments.id, documentId))).limit(1);
    if (!doc) throw new ApiError(404, "document_not_found", "The resume document was not found.");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [job] = await tx.insert(documentProcessingJobs).values({ organizationId: session.user.tenantId, projectId: app.projectId, applicationId, documentId, requestedByUserId: session.user.userId, idempotencyKey: `reprocess:${randomUUID()}`, pipelineVersion: "resume-pipeline-v1" }).returning();
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "application.document_processing_requested", resourceType: "document_processing_job", resourceId: job!.id, metadata: { source: "manager_reprocess" } });
      return job;
    });
  }
  async retry(session: AuthSession, applicationId: string, jobId: string, raw: unknown) {
    processingRetrySchema.parse(raw);
    await this.application(session, applicationId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [job] = await tx.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.organizationId, session.user.tenantId), eq(documentProcessingJobs.applicationId, applicationId), eq(documentProcessingJobs.id, jobId))).for("update").limit(1);
      if (!job) throw new ApiError(404, "processing_job_not_found", "The processing job was not found.");
      if (job.status !== "failed" && job.status !== "retryable_failure" && job.status !== "partially_completed") throw new ApiError(409, "processing_not_retryable", "Only a failed or partially completed job can be retried.");
      if (!job.lastErrorCode || !["ocr_unavailable", "ocr_failed", "ai_unavailable", "ai_failed", "processing_timeout", "storage_unavailable", "unknown"].includes(job.lastErrorCode)) throw new ApiError(409, "processing_not_retryable", "This failure cannot be retried. Correct the source document and start a new processing run.");
      const [updated] = await tx.insert(documentProcessingJobs).values({ organizationId: job.organizationId, projectId: job.projectId, applicationId: job.applicationId, documentId: job.documentId, requestedByUserId: session.user.userId, idempotencyKey: `retry:${job.id}:${randomUUID()}`, pipelineVersion: "resume-pipeline-v1" }).returning();
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "application.document_processing_retried", resourceType: "document_processing_job", resourceId: job.id, metadata: { attempt: job.attemptCount + 1 } });
      await insertAuditEvent(tx, { organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, eventType: "application.document_processing_requested", resourceType: "document_processing_job", resourceId: updated!.id, metadata: { source: "manager_retry" } });
      return updated;
    });
  }
}
