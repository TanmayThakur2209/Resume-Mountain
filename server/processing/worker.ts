import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { getDatabase } from "../db/client.ts";
import { applicationDocuments, applicationProfileSnapshotDocuments, applicationProfileSnapshots, documentProcessingJobs, documentProcessingPages } from "../db/schema/application-data.ts";
import { applications } from "../db/schema/applications.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { insertAuditEvent } from "../audit/service.ts";
import type { FileStorageProvider } from "../storage/types.ts";
import { PdfJsExtractor } from "./pdf-extractor.ts";
import { TesseractOcrProvider } from "./tesseract-ocr.ts";
import { buildModelDocumentText, identifyRepeatedBoilerplate, removeKnownBoilerplate, type NormalizedPage } from "./normalizer.ts";
import { extractPdfPages } from "./page-processing.ts";
import { EveProfileExtractor, RESUME_PROMPT_VERSION } from "./eve-profile-extractor.ts";
import { buildStoredProfile } from "./profile-builder.ts";
import { ProcessingFailure } from "./types.ts";
import { resolveAIModelConfig } from "../../agent/lib/ai-config.ts";

const PIPELINE = "resume-pipeline-v1";
const MODEL = resolveAIModelConfig().modelId;
const LEASE_MS = 10 * 60_000;

export class ResumeProcessingWorker {
  private timer?: NodeJS.Timeout;
  private active = false;
  private stopping = false;
  private readonly storage: FileStorageProvider;
  private readonly pollMs: number;
  constructor(storage: FileStorageProvider, pollMs = 1_000) { this.storage = storage; this.pollMs = pollMs; }
  start(): void { if (this.timer) return; this.timer = setInterval(() => void this.runOne().catch(() => console.error(JSON.stringify({ type: "resume_processing_worker_poll_failed" }))), this.pollMs); this.timer.unref(); void this.runOne().catch(() => console.error(JSON.stringify({ type: "resume_processing_worker_poll_failed" }))); }
  async stop(): Promise<void> { this.stopping = true; if (this.timer) clearInterval(this.timer); while (this.active) await new Promise((resolve) => setTimeout(resolve, 50)); }
  async runOne(): Promise<boolean> {
    if (this.active || this.stopping) return false;
    const db = getDatabase();
    const owner = randomUUID();
    const [job] = await db.transaction(async (tx) => {
      const [candidate] = await tx.select().from(documentProcessingJobs).where(or(and(eq(documentProcessingJobs.status, "queued"), lt(documentProcessingJobs.availableAt, new Date(Date.now() + 1))), and(eq(documentProcessingJobs.status, "processing"), lt(documentProcessingJobs.leaseExpiresAt!, new Date())))).orderBy(asc(documentProcessingJobs.availableAt)).for("update", { skipLocked: true }).limit(1);
      if (!candidate) return [];
      if (candidate.attemptCount >= candidate.maxAttempts) {
        await tx.update(documentProcessingJobs).set({ status: "failed", leaseOwner: null, leaseExpiresAt: null, lastErrorCode: "processing_timeout", lastErrorMessage: "Processing stopped after the allowed recovery attempts.", completedAt: new Date(), updatedAt: new Date() }).where(eq(documentProcessingJobs.id, candidate.id));
        await insertAuditEvent(tx, { organizationId: candidate.organizationId, actorType: "system", actorUserId: null, eventType: "application.document_processing_failed", resourceType: "document_processing_job", resourceId: candidate.id, metadata: { code: "processing_timeout" } });
        return [];
      }
      return tx.update(documentProcessingJobs).set({ status: "processing", stage: "validating", attemptCount: candidate.attemptCount + 1, leaseOwner: owner, leaseExpiresAt: new Date(Date.now() + LEASE_MS), startedAt: candidate.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(documentProcessingJobs.id, candidate.id)).returning();
    });
    if (!job) return false;
    const startedAtMs = Date.now();
    this.active = true;
    const heartbeat = setInterval(() => void db.update(documentProcessingJobs).set({ leaseExpiresAt: new Date(Date.now() + LEASE_MS), updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner))).catch(() => {}), 30_000);
    heartbeat.unref();
    try { await this.process(job.id, owner); }
    catch (error) { try { await this.fail(job.id, owner, error); } catch { console.error(JSON.stringify({ type: "resume_processing_failure_recording_failed", jobId: job.id, documentId: job.documentId, applicationId: job.applicationId, tenantId: job.organizationId, stage: job.stage })); } }
    finally { clearInterval(heartbeat); this.active = false; }
    const [finalJob] = await db.select({ status: documentProcessingJobs.status, stage: documentProcessingJobs.stage }).from(documentProcessingJobs).where(eq(documentProcessingJobs.id, job.id)).limit(1);
    console.info(JSON.stringify({ type: "resume_processing_finished", jobId: job.id, documentId: job.documentId, applicationId: job.applicationId, tenantId: job.organizationId, stage: finalJob?.stage ?? "unknown", outcome: finalJob?.status ?? "unknown", durationMs: Date.now() - startedAtMs }));
    return true;
  }
  private async process(jobId: string, owner: string): Promise<void> {
    const db = getDatabase();
    const [job] = await db.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.id, jobId), eq(documentProcessingJobs.leaseOwner, owner))).limit(1);
    if (!job) return;
    if (!(await this.isApplicationActive(job.organizationId, job.projectId, job.applicationId))) {
      await db.update(documentProcessingJobs).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, completedAt: new Date(), updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner)));
      return;
    }
    const [doc] = await db.select().from(applicationDocuments).where(and(eq(applicationDocuments.organizationId, job.organizationId), eq(applicationDocuments.applicationId, job.applicationId), eq(applicationDocuments.id, job.documentId))).limit(1);
    if (!doc) throw new ProcessingFailure("storage_unavailable", false);
    await db.insert((await import("../db/schema/persistence.ts")).auditEvents).values({ organizationId: job.organizationId, actorType: "system", actorUserId: null, eventType: "application.document_processing_started", resourceType: "document_processing_job", resourceId: job.id, metadata: { attempt: job.attemptCount } });
    const stream = await this.storage.get(doc.storageKey, doc.sha256Checksum);
    const parts: Buffer[] = [];
    let total = 0;
    for await (const chunk of stream) { total += Buffer.byteLength(chunk); if (total > 25 * 1024 * 1024) throw new ProcessingFailure("document_too_large", false); parts.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); }
    const pdf = await new PdfJsExtractor().open(Buffer.concat(parts));
    const ocr = new TesseractOcrProvider();
    let pageResult;
    try { pageResult = await extractPdfPages(pdf, ocr, async (stage) => { await db.update(documentProcessingJobs).set({ stage, leaseExpiresAt: new Date(Date.now() + LEASE_MS), updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner))); }); }
    finally { await pdf.close(); }
    const pages: NormalizedPage[] = pageResult.pages;
    const ocrFailure = pageResult.ocrFailure;
    const boilerplate = identifyRepeatedBoilerplate(pages);
    for (const page of pages) page.normalizedText = removeKnownBoilerplate(page.normalizedText, boilerplate);
    await db.insert(documentProcessingPages).values(pages.map((page) => ({ organizationId: job.organizationId, projectId: job.projectId, applicationId: job.applicationId, documentId: doc.id, processingJobId: job.id, attemptNumber: job.attemptCount, pageNumber: page.pageNumber, status: page.status, extractionMethod: page.extractionMethod, originalText: page.originalText, normalizedText: page.normalizedText, confidence: page.confidence, errorCode: page.errorCode, errorMessage: page.errorMessage })));
    await db.update(documentProcessingJobs).set({ stage: "normalizing", updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner)));
    const extractedText = buildModelDocumentText(pages.filter((page) => page.normalizedText).map(({ pageNumber, normalizedText }) => ({ pageNumber, normalizedText })));
    let extracted = null;
    let aiFailure: ProcessingFailure | undefined;
    if (extractedText && await this.isApplicationActive(job.organizationId, job.projectId, job.applicationId)) { await db.update(documentProcessingJobs).set({ stage: "extracting_profile", updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner))); if (extractedText.length > 180_000) aiFailure = new ProcessingFailure("text_limit_exceeded", false); else try { extracted = await new EveProfileExtractor().extract({ pages: pages.map((page) => ({ pageNumber: page.pageNumber, text: page.normalizedText })).filter((page) => page.text) }); } catch (error) { aiFailure = error instanceof ProcessingFailure ? error : new ProcessingFailure("ai_failed", true, error); } }
    await db.update(documentProcessingJobs).set({ stage: "validating_evidence", updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner)));
    const profile = buildStoredProfile({ extracted, pages, document: doc, jobId: job.id, modelId: extracted ? MODEL : null });
    const partial = Boolean(ocrFailure || aiFailure || pages.some((p) => p.status === "failed" || p.status === "no_text") || !extractedText || profile.missingInformation.some((entry) => entry.field === "profile_field" || entry.field === "extraction.sections"));
    await db.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, job.organizationId), eq(applications.projectId, job.projectId), eq(applications.id, job.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) { await tx.update(documentProcessingJobs).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, completedAt: new Date(), updatedAt: new Date() }).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner))); return; }
      const [locked] = await tx.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.id, job.id), eq(documentProcessingJobs.leaseOwner, owner))).for("update").limit(1);
      if (!locked) return;
      const [current] = await tx.select({ value: sql<number>`coalesce(max(${applicationProfileSnapshots.version}), 0) + 1` }).from(applicationProfileSnapshots).where(and(eq(applicationProfileSnapshots.organizationId, job.organizationId), eq(applicationProfileSnapshots.applicationId, job.applicationId)));
      const [snapshot] = await tx.insert(applicationProfileSnapshots).values({ organizationId: job.organizationId, applicationId: job.applicationId, version: current!.value, profileData: profile, processingJobId: job.id, pipelineVersion: PIPELINE, modelId: extracted ? MODEL : null, promptVersion: RESUME_PROMPT_VERSION }).returning();
      await tx.insert(applicationProfileSnapshotDocuments).values({ organizationId: job.organizationId, applicationId: job.applicationId, snapshotId: snapshot!.id, documentId: doc.id });
      await insertAuditEvent(tx, { organizationId: job.organizationId, actorType: "system", actorUserId: null, eventType: "application.profile_snapshot_created", resourceType: "document_processing_job", resourceId: job.id, metadata: { profileVersion: current!.value } });
      await tx.update(documentProcessingJobs).set({ status: partial ? "partially_completed" : "completed", stage: "completed", leaseOwner: null, leaseExpiresAt: null, completedAt: new Date(), updatedAt: new Date(), lastErrorCode: partial ? (aiFailure?.code ?? ocrFailure?.code ?? null) : null, lastErrorMessage: partial ? "Some content could not be processed; review the profile and source document." : null }).where(eq(documentProcessingJobs.id, job.id));
      if (partial) await insertAuditEvent(tx, { organizationId: job.organizationId, actorType: "system", actorUserId: null, eventType: "application.document_processing_partial", resourceType: "document_processing_job", resourceId: job.id, metadata: { pageCount: pages.length, profileVersion: current!.value, reason: aiFailure?.code === "ai_unavailable" ? "ai_unavailable" : aiFailure?.code === "text_limit_exceeded" ? "text_limit_exceeded" : aiFailure ? "ai_failed" : ocrFailure?.code === "ocr_unavailable" ? "ocr_unavailable" : ocrFailure ? "ocr_failed" : pages.some((page) => page.status === "no_text") ? "no_text" : "unsupported_evidence" } });
      else await insertAuditEvent(tx, { organizationId: job.organizationId, actorType: "system", actorUserId: null, eventType: "application.document_processing_completed", resourceType: "document_processing_job", resourceId: job.id, metadata: { pageCount: pages.length, profileVersion: current!.value } });
    });
  }
  private async isApplicationActive(organizationId: string, projectId: string, applicationId: string): Promise<boolean> {
    const db = getDatabase();
    const [row] = await db.select({ id: applications.id }).from(applications)
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, applications.organizationId), eq(recruitmentProjects.id, applications.projectId)))
      .where(and(eq(applications.organizationId, organizationId), eq(applications.projectId, projectId), eq(applications.id, applicationId), isNull(applications.deletedAt), isNull(recruitmentProjects.deletedAt))).limit(1);
    return Boolean(row);
  }
  private async fail(jobId: string, owner: string, error: unknown): Promise<void> {
    const db = getDatabase();
    const failure = error instanceof ProcessingFailure ? error : new ProcessingFailure("unknown", true, error);
    const [job] = await db.select().from(documentProcessingJobs).where(and(eq(documentProcessingJobs.id, jobId), eq(documentProcessingJobs.leaseOwner, owner))).limit(1);
    if (!job) return;
    const retry = failure.retryable && job.attemptCount < job.maxAttempts;
    await db.update(documentProcessingJobs).set({ status: retry ? "queued" : "failed", stage: "queued", leaseOwner: null, leaseExpiresAt: null, availableAt: new Date(Date.now() + Math.min(300_000, 5_000 * 2 ** Math.max(0, job.attemptCount - 1))), lastErrorCode: failure.code, lastErrorMessage: "Resume processing did not complete. Review the file or try again later.", updatedAt: new Date(), completedAt: retry ? null : new Date() }).where(eq(documentProcessingJobs.id, job.id));
    await insertAuditEvent(db, { organizationId: job.organizationId, actorType: "system", actorUserId: null, eventType: "application.document_processing_failed", resourceType: "document_processing_job", resourceId: job.id, metadata: { code: failure.code } });
    console.info(JSON.stringify({ type: "resume_processing_failed", jobId: job.id, documentId: job.documentId, applicationId: job.applicationId, tenantId: job.organizationId, stage: job.stage, outcome: retry ? "retry_scheduled" : "failed" }));
  }
}
