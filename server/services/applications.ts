import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { and, asc, count, desc, eq, ilike, inArray, isNull, max, sql } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { applicationAnswers, applicationDocuments, applicationProfileSnapshots, applicationQuestions, documentProcessingJobs } from "../db/schema/application-data.ts";
import { candidates } from "../db/schema/candidates.ts";
import { applicationNoteRevisions, applicationNotes, applicationStatusHistory, applicationImportRecords, applicationImportSessions, candidateDuplicateSuggestions } from "../db/schema/recruitment.ts";
import { projectConfigurationVersions } from "../db/schema/project-configurations.ts";
import { organizationMemberships } from "../db/schema/memberships.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { communications } from "../db/schema/communications.ts";
import { evaluationBatchItems } from "../db/schema/evaluations.ts";
import { projectMemberships } from "../db/schema/project-memberships.ts";
import { refreshEvaluationBatchStatus } from "./evaluation-batch-state.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { validateAnswerValue, applicationQuestionInputSchema } from "../../shared/schemas/application-data.ts";
import { applicationListQuerySchema, confirmImportSchema, duplicateReviewSchema, importUploadSchema, noteInputSchema, publicApplicationSchema, statusChangeSchema, updateImportRecordSchema } from "../../shared/schemas/recruitment.ts";
import type { FileStorageProvider } from "../storage/types.ts";

const transitions: Record<string, readonly string[]> = {
  received: ["in_review", "shortlisted", "rejected", "withdrawn"],
  in_review: ["shortlisted", "rejected", "withdrawn"],
  shortlisted: ["interviewing", "rejected", "withdrawn"],
  interviewing: ["offered", "rejected", "withdrawn"],
  offered: ["hired", "rejected", "withdrawn"],
  hired: [], rejected: [], withdrawn: [],
};

export interface CandidateMatch { id: string; fullName: string | null; email: string | null; phone: string | null; signal: "email" | "phone" }

function normalizeEmail(email: string | null | undefined): string | null { return email?.trim().toLocaleLowerCase("en-US") || null; }
function normalizePhone(phone: string | null | undefined): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  return digits.length >= 7 ? digits : null;
}
function sha256(value: string | Buffer): string { return createHash("sha256").update(value).digest("hex"); }
function requestChecksum(input: { name: string; email: string; phone?: string | null; answers: unknown[]; configurationVersion: number; resumeChecksum: string }): string {
  return sha256(JSON.stringify({ ...input, email: normalizeEmail(input.email), phone: normalizePhone(input.phone) }));
}

export class ApplicationService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly authorization: AuthorizationService;
  private readonly storage: FileStorageProvider;

  constructor(storage: FileStorageProvider, database: ReturnType<typeof getDatabase> = getDatabase()) { this.storage = storage; this.database = database; this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database)); }

  private async assertProjectAccess(session: AuthSession, projectId: string, permission: "view" | "manage" | "evaluate"): Promise<void> {
    await this.authorization.requireProjectAccess(session, projectId, permission);
  }

  async list(session: AuthSession, rawQuery: unknown) {
    const query = applicationListQuerySchema.parse(rawQuery);
    if (!query.projectId) throw new ApiError(400, "project_required", "Choose a recruitment project to view applications.");
    await this.assertProjectAccess(session, query.projectId, "view");
    const conditions = [eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, query.projectId), isNull(applications.deletedAt)];
    if (query.status) conditions.push(eq(applications.status, query.status));
    if (query.source) conditions.push(eq(applications.source, query.source));
    if (query.search) conditions.push(sql`(${ilike(candidates.fullName, `%${query.search}%`)} or ${ilike(candidates.email, `%${query.search}%`)})`);
    const where = and(...conditions);
    const rows = await this.database.select({ id: applications.id, publicReference: applications.publicReference, status: applications.status, source: applications.source, sourceInformation: applications.sourceInformation, appliedAt: applications.appliedAt, candidateId: candidates.id, candidateName: candidates.fullName, candidateEmail: candidates.email, candidatePhone: candidates.phone, projectId: applications.projectId, projectName: recruitmentProjects.name })
      .from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, applications.organizationId), eq(recruitmentProjects.id, applications.projectId)))
        .where(where).orderBy(
          query.sortBy === "candidateName" ? (query.sortOrder === "asc" ? asc(candidates.fullName) : desc(candidates.fullName)) :
            query.sortBy === "status" ? (query.sortOrder === "asc" ? asc(applications.status) : desc(applications.status)) :
              (query.sortOrder === "asc" ? asc(applications.appliedAt) : desc(applications.appliedAt)),
          desc(applications.id),
        ).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.database.select({ value: count() }).from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId))).where(where);
    return { items: rows, total: total?.value ?? 0, page: query.page, pageSize: query.pageSize };
  }

  async details(session: AuthSession, applicationId: string) {
    const [application] = await this.database.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, application.projectId, "view");
    const [candidate] = await this.database.select().from(candidates).where(and(eq(candidates.organizationId, session.user.tenantId), eq(candidates.id, application.candidateId))).limit(1);
    const [project] = await this.database.select({ id: recruitmentProjects.id, name: recruitmentProjects.name, status: recruitmentProjects.status, recruitmentMode: recruitmentProjects.recruitmentMode, currentUserProjectRole: projectMemberships.role }).from(recruitmentProjects)
      .leftJoin(projectMemberships, and(eq(projectMemberships.organizationId, recruitmentProjects.organizationId), eq(projectMemberships.projectId, recruitmentProjects.id), eq(projectMemberships.userId, session.user.userId), eq(projectMemberships.status, "active")))
      .where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, application.projectId))).limit(1);
    const documents = await this.database.select({ id: applicationDocuments.id, originalFilename: applicationDocuments.originalFilename, documentType: applicationDocuments.documentType, fileSizeBytes: applicationDocuments.fileSizeBytes, createdAt: applicationDocuments.createdAt }).from(applicationDocuments).where(and(eq(applicationDocuments.organizationId, session.user.tenantId), eq(applicationDocuments.applicationId, applicationId))).orderBy(desc(applicationDocuments.createdAt));
    const answers = await this.database.select({ id: applicationAnswers.id, questionId: applicationAnswers.questionId, questionText: applicationAnswers.questionTextSnapshot, questionType: applicationAnswers.questionTypeSnapshot, value: applicationAnswers.answerValue, createdAt: applicationAnswers.createdAt }).from(applicationAnswers).where(and(eq(applicationAnswers.organizationId, session.user.tenantId), eq(applicationAnswers.applicationId, applicationId)));
    const notes = await this.database.select().from(applicationNotes).where(and(eq(applicationNotes.organizationId, session.user.tenantId), eq(applicationNotes.applicationId, applicationId))).orderBy(desc(applicationNotes.createdAt));
    const statusHistory = await this.database.select().from(applicationStatusHistory).where(and(eq(applicationStatusHistory.organizationId, session.user.tenantId), eq(applicationStatusHistory.applicationId, applicationId))).orderBy(desc(applicationStatusHistory.occurredAt));
    const profileSnapshots = await this.database.select({ id: applicationProfileSnapshots.id, version: applicationProfileSnapshots.version, createdAt: applicationProfileSnapshots.createdAt, createdByUserId: applicationProfileSnapshots.createdByUserId }).from(applicationProfileSnapshots).where(and(eq(applicationProfileSnapshots.organizationId, session.user.tenantId), eq(applicationProfileSnapshots.applicationId, applicationId))).orderBy(desc(applicationProfileSnapshots.version));
    const duplicates = await this.database.select({ id: candidateDuplicateSuggestions.id, candidateId: candidateDuplicateSuggestions.possibleCandidateId, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone, signal: candidateDuplicateSuggestions.signal, status: candidateDuplicateSuggestions.status, createdAt: candidateDuplicateSuggestions.createdAt }).from(candidateDuplicateSuggestions)
      .innerJoin(candidates, and(eq(candidates.organizationId, candidateDuplicateSuggestions.organizationId), eq(candidates.id, candidateDuplicateSuggestions.possibleCandidateId)))
      .where(and(eq(candidateDuplicateSuggestions.organizationId, session.user.tenantId), eq(candidateDuplicateSuggestions.applicationId, applicationId))).orderBy(desc(candidateDuplicateSuggestions.createdAt));
    return { ...application, candidate, project, documents, answers, notes, statusHistory, profileSnapshots, duplicateSuggestions: duplicates };
  }

  async changeStatus(session: AuthSession, applicationId: string, rawInput: unknown) {
    const { status } = statusChangeSchema.parse(rawInput);
    const [existing] = await this.database.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!existing) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, existing.projectId, "manage");
    if (existing.status === status) return existing;
    if (!transitions[existing.status]?.includes(status)) throw new ApiError(409, "invalid_application_transition", `Cannot change application status from ${existing.status} to ${status}.`);
    return this.database.transaction(async (tx) => {
      const [locked] = await tx.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!locked || locked.status !== existing.status) throw new ApiError(409, "application_changed", "The application changed during your request. Refresh and try again.");
      const [updated] = await tx.update(applications).set({ status, updatedAt: new Date() }).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId))).returning();
      await tx.insert(applicationStatusHistory).values({ organizationId: session.user.tenantId, projectId: existing.projectId, applicationId, fromStatus: existing.status, toStatus: status, actorType: "user", actorUserId: session.user.userId });
      await insertAuditEvent(tx, { eventType: "application.status_changed", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: applicationId, metadata: { fromStatus: existing.status, toStatus: status } });
      return updated;
    });
  }

  async delete(session: AuthSession, applicationId: string) {
    const [application] = await this.database.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, application.projectId, "manage");
    if (application.deletedAt) return { id: applicationId, deleted: true, alreadyDeleted: true };
    return this.database.transaction(async (tx) => {
      const [locked] = await tx.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "application_not_found", "The application was not found.");
      if (locked.deletedAt) return { id: applicationId, deleted: true, alreadyDeleted: true };
      const [inFlight] = await tx.select({ id: communications.id }).from(communications).where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.applicationId, applicationId), eq(communications.status, "sending"))).limit(1);
      if (inFlight) throw new ApiError(409, "communication_in_progress", "Wait for the approved communication attempt to finish before deleting this application.");
      const now = new Date();
      await tx.update(applications).set({ deletedAt: now, updatedAt: now }).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt)));
      await tx.update(documentProcessingJobs).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, completedAt: now, updatedAt: now })
        .where(and(eq(documentProcessingJobs.organizationId, session.user.tenantId), eq(documentProcessingJobs.applicationId, applicationId), inArray(documentProcessingJobs.status, ["queued", "processing"])));
      const cancelledItems = await tx.update(evaluationBatchItems).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, updatedAt: now })
        .where(and(eq(evaluationBatchItems.organizationId, session.user.tenantId), eq(evaluationBatchItems.applicationId, applicationId), inArray(evaluationBatchItems.status, ["queued", "processing", "retryable_failure"]))).returning({ batchId: evaluationBatchItems.batchId });
      for (const batchId of new Set(cancelledItems.map(row => row.batchId))) await refreshEvaluationBatchStatus(tx, session.user.tenantId, batchId);
      await insertAuditEvent(tx, { eventType: "application.deleted", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: applicationId, metadata: { projectId: application.projectId } });
      return { id: applicationId, deleted: true, alreadyDeleted: false };
    });
  }

  async createNote(session: AuthSession, applicationId: string, rawInput: unknown) {
    const { body } = noteInputSchema.parse(rawInput);
    const [application] = await this.database.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, application.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [note] = await tx.insert(applicationNotes).values({ organizationId: session.user.tenantId, projectId: application.projectId, applicationId, authorUserId: session.user.userId, body }).returning();
      await insertAuditEvent(tx, { eventType: "application.note_created", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: applicationId, metadata: { noteId: note!.id } });
      return note;
    });
  }

  async updateNote(session: AuthSession, applicationId: string, noteId: string, rawInput: unknown) {
    const { body } = noteInputSchema.parse(rawInput);
    const [application] = await this.database.select({ projectId: applications.projectId }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, application.projectId, "manage");
    const [note] = await this.database.select().from(applicationNotes).where(and(eq(applicationNotes.organizationId, session.user.tenantId), eq(applicationNotes.applicationId, applicationId), eq(applicationNotes.id, noteId))).limit(1);
    if (!note) throw new ApiError(404, "note_not_found", "The application note was not found.");
    await this.assertProjectAccess(session, note.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [locked] = await tx.select().from(applicationNotes).where(and(eq(applicationNotes.organizationId, session.user.tenantId), eq(applicationNotes.id, noteId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "note_not_found", "The application note was not found.");
      await tx.insert(applicationNoteRevisions).values({ organizationId: session.user.tenantId, projectId: note.projectId, applicationId, noteId, previousBody: locked.body, editedByUserId: session.user.userId });
      const [updated] = await tx.update(applicationNotes).set({ body, updatedAt: new Date() }).where(and(eq(applicationNotes.organizationId, session.user.tenantId), eq(applicationNotes.id, noteId))).returning();
      await insertAuditEvent(tx, { eventType: "application.note_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: applicationId, metadata: { noteId } });
      return updated;
    });
  }

  async reviewDuplicate(session: AuthSession, suggestionId: string, rawInput: unknown) {
    const { decision } = duplicateReviewSchema.parse(rawInput);
    const [suggestion] = await this.database.select().from(candidateDuplicateSuggestions).where(and(eq(candidateDuplicateSuggestions.organizationId, session.user.tenantId), eq(candidateDuplicateSuggestions.id, suggestionId), eq(candidateDuplicateSuggestions.status, "suggested"))).limit(1);
    if (!suggestion) throw new ApiError(404, "duplicate_suggestion_not_found", "The duplicate suggestion was not found or has already been reviewed.");
    await this.assertProjectAccess(session, suggestion.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select().from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, suggestion.applicationId), eq(applications.projectId, suggestion.projectId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      if (decision === "confirmed") {
        const [existingInProject] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, suggestion.projectId), eq(applications.candidateId, suggestion.possibleCandidateId), sql`${applications.id} <> ${suggestion.applicationId}`)).limit(1);
        if (existingInProject) throw new ApiError(409, "candidate_already_applied", "The matched candidate already has an application for this project. The applications were left unchanged.");
        await tx.update(applications).set({ candidateId: suggestion.possibleCandidateId, updatedAt: new Date() }).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, suggestion.applicationId)));
      }
      const [updated] = await tx.update(candidateDuplicateSuggestions).set({ status: decision, reviewedByUserId: session.user.userId, reviewedAt: new Date() }).where(and(eq(candidateDuplicateSuggestions.organizationId, session.user.tenantId), eq(candidateDuplicateSuggestions.id, suggestionId), eq(candidateDuplicateSuggestions.status, "suggested"))).returning();
      if (!updated) throw new ApiError(409, "duplicate_suggestion_reviewed", "This suggestion has already been reviewed.");
      const eventType = decision === "confirmed" ? "candidate.duplicate_confirmed" : "candidate.duplicate_dismissed";
      await insertAuditEvent(tx, { eventType, organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "candidate_duplicate_suggestion", resourceId: suggestionId, metadata: { signal: suggestion.signal } });
      return updated;
    });
  }

  async getDocument(session: AuthSession, applicationId: string, documentId: string) {
    const [row] = await this.database.select().from(applicationDocuments).where(and(eq(applicationDocuments.organizationId, session.user.tenantId), eq(applicationDocuments.applicationId, applicationId), eq(applicationDocuments.id, documentId))).limit(1);
    if (!row) throw new ApiError(404, "document_not_found", "The resume document was not found.");
    const [application] = await this.database.select({ projectId: applications.projectId }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.assertProjectAccess(session, application.projectId, "view");
    return { row, stream: await this.storage.get(row.storageKey, row.sha256Checksum) };
  }

  async submitPublic(publicId: string, rawInput: unknown) {
    const input = publicApplicationSchema.parse(rawInput);
    const [project] = await this.database.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.publicId, publicId), eq(recruitmentProjects.recruitmentMode, "public"), eq(recruitmentProjects.status, "active"), isNull(recruitmentProjects.deletedAt))).limit(1);
    if (!project) throw new ApiError(404, "job_not_found", "This public job is unavailable.");
    const configuration = project.configuration as { applicationDeadline?: string | null };
    if (configuration.applicationDeadline && new Date(configuration.applicationDeadline).getTime() < Date.now()) throw new ApiError(410, "application_closed", "Applications are no longer being accepted for this job.");
    const [version] = await this.database.select().from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, project.organizationId), eq(projectConfigurationVersions.projectId, project.id), eq(projectConfigurationVersions.version, input.configurationVersion))).limit(1);
    if (!version) throw new ApiError(409, "form_updated", "The application form changed. Reload the job and try again.");
    const questionSnapshot = version.questions as Array<{ id: string; questionText: string; questionType: "short_text" | "long_text" | "single_choice" | "multiple_choice" | "boolean"; required: boolean; displayOrder: number; options: Array<{ value: string; label: string }> | null }>;
    validateAnswers(input.answers, questionSnapshot);
    const fileBuffer = decodeBase64(input.resume.base64);
    const resumeChecksum = sha256(fileBuffer);
    const checksum = requestChecksum({ name: input.name, email: input.email, phone: input.phone, answers: input.answers, configurationVersion: input.configurationVersion, resumeChecksum });
    const [existingKey] = await this.database.select().from(applications).where(and(eq(applications.organizationId, project.organizationId), eq(applications.projectId, project.id), eq(applications.idempotencyKey, input.idempotencyKey), isNull(applications.deletedAt))).limit(1);
    if (existingKey) {
      if (existingKey.requestChecksum !== checksum) throw new ApiError(409, "idempotency_conflict", "This submission key has already been used for different application data.");
      return { confirmationReference: existingKey.publicReference, alreadySubmitted: true };
    }
    const email = normalizeEmail(input.email)!;
    const phone = normalizePhone(input.phone);
    const existingEmailApplication = await this.database.select({ id: applications.id }).from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId))).where(and(eq(applications.organizationId, project.organizationId), eq(applications.projectId, project.id), isNull(applications.deletedAt), eq(candidates.normalizedEmail, email))).limit(1);
    if (existingEmailApplication.length) throw new ApiError(409, "application_already_received", "An application using this email has already been received for this job.");
    const stored = await this.storage.put({ stream: Readable.from([fileBuffer]), originalFilename: input.resume.filename, claimedMimeType: input.resume.mimeType });
    try {
      const result = await this.database.transaction(async (tx) => {
        const [locked] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, project.organizationId), eq(recruitmentProjects.id, project.id))).for("update").limit(1);
        if (!locked || locked.deletedAt || locked.status !== "active" || locked.recruitmentMode !== "public") throw new ApiError(409, "job_unavailable", "This job is no longer accepting applications.");
        const lockedConfiguration = locked.configuration as { applicationDeadline?: string | null };
        if (lockedConfiguration.applicationDeadline && new Date(lockedConfiguration.applicationDeadline).getTime() < Date.now()) throw new ApiError(410, "application_closed", "Applications are no longer being accepted for this job.");
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${project.organizationId}:${project.id}:${email}`}, 0))`);
        const [sameRequest] = await tx.select().from(applications).where(and(eq(applications.organizationId, project.organizationId), eq(applications.projectId, project.id), eq(applications.idempotencyKey, input.idempotencyKey), isNull(applications.deletedAt))).limit(1);
        if (sameRequest) {
          if (sameRequest.requestChecksum !== checksum) throw new ApiError(409, "idempotency_conflict", "This submission key has already been used for different application data.");
          return { confirmationReference: sameRequest.publicReference, alreadySubmitted: true };
        }
        const [emailApplication] = await tx.select({ id: applications.id }).from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId))).where(and(eq(applications.organizationId, project.organizationId), eq(applications.projectId, project.id), isNull(applications.deletedAt), eq(candidates.normalizedEmail, email))).limit(1);
        if (emailApplication) throw new ApiError(409, "application_already_received", "An application using this email has already been received for this job.");
        const [candidate] = await tx.insert(candidates).values({ organizationId: project.organizationId, fullName: input.name, email: input.email.trim(), normalizedEmail: email, phone: input.phone?.trim() ?? null, normalizedPhone: phone }).returning();
        const [application] = await tx.insert(applications).values({ organizationId: project.organizationId, projectId: project.id, candidateId: candidate!.id, source: "public_application", configurationVersion: version.version, idempotencyKey: input.idempotencyKey, requestChecksum: checksum }).returning();
        const [document] = await tx.insert(applicationDocuments).values({ organizationId: project.organizationId, applicationId: application!.id, documentType: "resume", originalFilename: stored.originalFilename, storageKey: stored.storageKey, mimeType: stored.mimeType, fileSizeBytes: stored.fileSizeBytes, sha256Checksum: stored.sha256Checksum, uploadedByUserId: null }).returning();
        const [processingJob] = await tx.insert(documentProcessingJobs).values({ organizationId: project.organizationId, projectId: project.id, applicationId: application!.id, documentId: document!.id, idempotencyKey: `initial:${document!.id}:${document!.sha256Checksum}`, pipelineVersion: "resume-pipeline-v1" }).returning();
        for (const answer of input.answers) {
          const question = questionSnapshot.find((item) => item.id === answer.questionId)!;
          await tx.insert(applicationAnswers).values({ organizationId: project.organizationId, projectId: project.id, applicationId: application!.id, questionId: question.id, questionTextSnapshot: question.questionText, questionTypeSnapshot: question.questionType, answerValue: answer.value as string | string[] | boolean });
        }
        await tx.insert(applicationStatusHistory).values({ organizationId: project.organizationId, projectId: project.id, applicationId: application!.id, fromStatus: null, toStatus: "received", actorType: "system", actorUserId: null });
        await insertAuditEvent(tx, { eventType: "application.submitted", organizationId: project.organizationId, actorType: "system", actorUserId: null, resourceType: "application", resourceId: application!.id, metadata: { source: "public_application" } });
        await insertAuditEvent(tx, { eventType: "application.document_uploaded", organizationId: project.organizationId, actorType: "system", actorUserId: null, resourceType: "application_document", resourceId: document!.id, metadata: { documentType: "resume", fileSizeBytes: stored.fileSizeBytes } });
        await insertAuditEvent(tx, { eventType: "application.document_processing_requested", organizationId: project.organizationId, actorType: "system", actorUserId: null, resourceType: "document_processing_job", resourceId: processingJob!.id, metadata: { source: "public_submission" } });
        await this.createDuplicateSuggestions(tx, { organizationId: project.organizationId, projectId: project.id, applicationId: application!.id, candidateId: candidate!.id, email, phone, actor: "system" });
        return { confirmationReference: application!.publicReference, alreadySubmitted: false };
      });
      if (result.alreadySubmitted) await this.storage.delete(stored.storageKey).catch(() => console.error(JSON.stringify({ type: "storage_compensation_failed", operation: "public_idempotent_replay", storageKey: stored.storageKey })));
      return result;
    } catch (error) {
      await this.storage.delete(stored.storageKey).catch(() => console.error(JSON.stringify({ type: "storage_compensation_failed", operation: "public_submission", storageKey: stored.storageKey })));
      if (error instanceof ApiError) throw error;
      if (isUniqueViolation(error)) {
        const [prior] = await this.database.select().from(applications).where(and(eq(applications.organizationId, project.organizationId), eq(applications.projectId, project.id), eq(applications.idempotencyKey, input.idempotencyKey))).limit(1);
        if (prior?.requestChecksum === checksum) return { confirmationReference: prior.publicReference, alreadySubmitted: true };
        if (prior) throw new ApiError(409, "idempotency_conflict", "This submission key has already been used for different application data.");
        throw new ApiError(409, "application_already_received", "An application using this email has already been received for this job.");
      }
      throw error;
    }
  }

  async createImportSession(session: AuthSession, projectId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    const [project] = await this.database.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
    if (!project || project.recruitmentMode !== "private" || ["closed", "archived"].includes(project.status)) throw new ApiError(404, "private_project_not_found", "An editable private recruitment project was not found.");
    const [created] = await this.database.insert(applicationImportSessions).values({ organizationId: session.user.tenantId, projectId, createdByUserId: session.user.userId }).returning();
    return created;
  }

  async uploadImportFile(session: AuthSession, projectId: string, importSessionId: string, rawInput: unknown) {
    const input = importUploadSchema.parse(rawInput);
    await this.assertProjectAccess(session, projectId, "manage");
    const [importSession] = await this.database.select().from(applicationImportSessions).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.projectId, projectId), eq(applicationImportSessions.id, importSessionId), eq(applicationImportSessions.status, "open"))).limit(1);
    if (!importSession) throw new ApiError(404, "import_session_not_found", "The open import session was not found.");
    const bytes = decodeBase64(input.base64);
    const checksum = sha256(bytes);
    const [existing] = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.uploadKey, input.uploadKey))).limit(1);
    if (existing) {
      if (existing.originalFilename !== input.filename || existing.sha256Checksum !== checksum) throw new ApiError(409, "upload_key_conflict", "This upload retry key belongs to a different file.");
      return existing;
    }
    const stored = await this.storage.put({ stream: Readable.from([bytes]), originalFilename: input.filename, claimedMimeType: input.mimeType });
    try {
      const [created] = await this.database.insert(applicationImportRecords).values({ organizationId: session.user.tenantId, projectId, importSessionId, uploadKey: input.uploadKey, originalFilename: stored.originalFilename, storageKey: stored.storageKey, fileSizeBytes: stored.fileSizeBytes, sha256Checksum: stored.sha256Checksum }).returning();
      return created;
    } catch (error) {
      await this.storage.delete(stored.storageKey).catch(() => console.error(JSON.stringify({ type: "storage_compensation_failed", operation: "private_upload_record", storageKey: stored.storageKey })));
      if (isUniqueViolation(error)) throw new ApiError(409, "upload_key_conflict", "This upload retry key has already been used.");
      throw error;
    }
  }

  async getImportSession(session: AuthSession, projectId: string, importSessionId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    const [importSession] = await this.database.select().from(applicationImportSessions).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.projectId, projectId), eq(applicationImportSessions.id, importSessionId))).limit(1);
    if (!importSession) throw new ApiError(404, "import_session_not_found", "The import session was not found.");
    const records = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.importSessionId, importSessionId))).orderBy(applicationImportRecords.createdAt);
    const enriched = await Promise.all(records.map(async (record) => ({ ...record, possibleMatches: await this.findCandidateMatches(session.user.tenantId, record.normalizedEmail, record.normalizedPhone, record.existingCandidateId ?? undefined) })));
    return { ...importSession, records: enriched };
  }

  async updateImportRecord(session: AuthSession, projectId: string, importSessionId: string, recordId: string, rawInput: unknown) {
    const input = updateImportRecordSchema.parse(rawInput);
    await this.assertProjectAccess(session, projectId, "manage");
    const [record] = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.projectId, projectId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.id, recordId), eq(applicationImportRecords.status, "uploaded"))).limit(1);
    if (!record) throw new ApiError(404, "import_record_not_found", "The uploaded import record was not found.");
    if (input.existingCandidateId) {
      const [candidate] = await this.database.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.organizationId, session.user.tenantId), eq(candidates.id, input.existingCandidateId))).limit(1);
      if (!candidate) throw new ApiError(404, "candidate_not_found", "The candidate was not found in this organization.");
    }
    const email = input.candidateEmail === undefined ? record.candidateEmail : input.candidateEmail;
    const phone = input.candidatePhone === undefined ? record.candidatePhone : input.candidatePhone;
    const [updated] = await this.database.update(applicationImportRecords).set({
      ...(input.candidateName !== undefined ? { candidateName: input.candidateName } : {}),
      ...(input.candidateEmail !== undefined ? { candidateEmail: input.candidateEmail, normalizedEmail: normalizeEmail(input.candidateEmail) } : {}),
      ...(input.candidatePhone !== undefined ? { candidatePhone: input.candidatePhone, normalizedPhone: normalizePhone(input.candidatePhone) } : {}),
      ...(input.sourceInformation !== undefined ? { sourceInformation: input.sourceInformation } : {}),
      ...(input.managerNotes !== undefined ? { managerNotes: input.managerNotes } : {}),
      ...(input.existingCandidateId !== undefined ? { existingCandidateId: input.existingCandidateId } : {}),
      updatedAt: new Date(),
    }).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.id, recordId))).returning();
    const possibleMatches = await this.findCandidateMatches(session.user.tenantId, normalizeEmail(email), normalizePhone(phone), updated?.existingCandidateId ?? undefined);
    return { ...updated, possibleMatches };
  }

  async discardImportRecord(session: AuthSession, projectId: string, importSessionId: string, recordId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    const [record] = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.projectId, projectId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.id, recordId), eq(applicationImportRecords.status, "uploaded"))).limit(1);
    if (!record) throw new ApiError(404, "import_record_not_found", "The uploaded import record was not found.");
    await this.storage.delete(record.storageKey).catch((error: unknown) => { if (!(error && typeof error === "object" && "code" in error && error.code === "not_found")) throw error; });
    const [discarded] = await this.database.update(applicationImportRecords).set({ status: "discarded", updatedAt: new Date() }).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.id, recordId), eq(applicationImportRecords.status, "uploaded"))).returning();
    return discarded;
  }

  async cancelImportSession(session: AuthSession, projectId: string, importSessionId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    const [importSession] = await this.database.transaction(async (tx) => {
      const [current] = await tx.select().from(applicationImportSessions).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.projectId, projectId), eq(applicationImportSessions.id, importSessionId))).for("update").limit(1);
      if (!current || !["open", "cancelling"].includes(current.status)) throw new ApiError(409, "import_session_closed", "This import session cannot be cancelled.");
      if (current.status === "open") await tx.update(applicationImportSessions).set({ status: "cancelling", updatedAt: new Date() }).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.id, importSessionId)));
      return [current] as const;
    });
    const rows = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.status, "uploaded")));
    for (const row of rows) {
      await this.storage.delete(row.storageKey).catch((error: unknown) => { if (!(error && typeof error === "object" && "code" in error && error.code === "not_found")) throw error; });
    }
    return this.database.transaction(async (tx) => {
      const [locked] = await tx.select().from(applicationImportSessions).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.id, importSessionId))).for("update").limit(1);
      if (!locked || locked.status !== "cancelling") throw new ApiError(409, "import_session_closed", "This import session has already been closed.");
      await tx.update(applicationImportRecords).set({ status: "discarded", updatedAt: new Date() }).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.status, "uploaded")));
      const [updated] = await tx.update(applicationImportSessions).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.id, importSessionId))).returning();
      return updated;
    });
  }

  async confirmImport(session: AuthSession, projectId: string, importSessionId: string, rawInput: unknown) {
    const { recordIds } = confirmImportSchema.parse(rawInput);
    await this.assertProjectAccess(session, projectId, "manage");
    const selectedIds = new Set(recordIds);
    if (selectedIds.size !== recordIds.length) throw new ApiError(400, "duplicate_import_record", "Each import record can be confirmed only once.");
    const staged = await this.database.select().from(applicationImportRecords).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.projectId, projectId), eq(applicationImportRecords.importSessionId, importSessionId), eq(applicationImportRecords.status, "uploaded")));
    if (staged.length !== selectedIds.size || staged.some((row) => !selectedIds.has(row.id))) throw new ApiError(400, "incomplete_import_review", "Review every uploaded file, or discard it, before confirming the import.");
    for (const record of staged) {
      const stream = await this.storage.get(record.storageKey, record.sha256Checksum);
      stream.destroy();
    }
    return this.database.transaction(async (tx) => {
      const [importSession] = await tx.select().from(applicationImportSessions).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.projectId, projectId), eq(applicationImportSessions.id, importSessionId))).for("update").limit(1);
      if (!importSession || importSession.status !== "open") throw new ApiError(409, "import_session_closed", "This import session was already confirmed or cancelled.");
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId), isNull(recruitmentProjects.deletedAt))).for("update").limit(1);
      if (!project || project.recruitmentMode !== "private" || ["closed", "archived"].includes(project.status)) throw new ApiError(409, "private_project_closed", "This private project is no longer accepting imports.");
      const [latest] = await tx.select({ version: max(projectConfigurationVersions.version) }).from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, session.user.tenantId), eq(projectConfigurationVersions.projectId, projectId)));
      const results = [];
      for (const record of staged) {
        let candidateId = record.existingCandidateId;
        if (candidateId) {
          const [candidate] = await tx.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.organizationId, session.user.tenantId), eq(candidates.id, candidateId))).limit(1);
          if (!candidate) throw new ApiError(404, "candidate_not_found", "A selected existing candidate is no longer available.");
        } else {
          const [candidate] = await tx.insert(candidates).values({ organizationId: session.user.tenantId, fullName: record.candidateName, email: record.candidateEmail, normalizedEmail: record.normalizedEmail, phone: record.candidatePhone, normalizedPhone: record.normalizedPhone }).returning({ id: candidates.id });
          candidateId = candidate!.id;
        }
        const [prior] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, projectId), eq(applications.candidateId, candidateId))).limit(1);
        if (prior) throw new ApiError(409, "candidate_already_applied", "A selected candidate already has an application for this project. Review the import and choose a different candidate or discard the file.");
        const [application] = await tx.insert(applications).values({ organizationId: session.user.tenantId, projectId, candidateId, source: "private_upload", sourceInformation: record.sourceInformation, configurationVersion: latest?.version ?? null }).returning();
        const [document] = await tx.insert(applicationDocuments).values({ organizationId: session.user.tenantId, applicationId: application!.id, documentType: "resume", originalFilename: record.originalFilename, storageKey: record.storageKey, mimeType: "application/pdf", fileSizeBytes: record.fileSizeBytes, sha256Checksum: record.sha256Checksum, uploadedByUserId: session.user.userId }).returning();
        const [processingJob] = await tx.insert(documentProcessingJobs).values({ organizationId: session.user.tenantId, projectId, applicationId: application!.id, documentId: document!.id, requestedByUserId: session.user.userId, idempotencyKey: `initial:${document!.id}:${document!.sha256Checksum}`, pipelineVersion: "resume-pipeline-v1" }).returning();
        await tx.insert(applicationStatusHistory).values({ organizationId: session.user.tenantId, projectId, applicationId: application!.id, fromStatus: null, toStatus: "received", actorType: "user", actorUserId: session.user.userId });
        if (record.managerNotes?.trim()) {
          const [note] = await tx.insert(applicationNotes).values({ organizationId: session.user.tenantId, projectId, applicationId: application!.id, authorUserId: session.user.userId, body: record.managerNotes }).returning();
          await insertAuditEvent(tx, { eventType: "application.note_created", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: application!.id, metadata: { noteId: note!.id } });
        }
        await insertAuditEvent(tx, { eventType: "application.imported", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: application!.id, metadata: { source: "private_upload" } });
        await insertAuditEvent(tx, { eventType: "application.document_uploaded", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application_document", resourceId: document!.id, metadata: { documentType: "resume", fileSizeBytes: record.fileSizeBytes } });
        await insertAuditEvent(tx, { eventType: "application.document_processing_requested", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "document_processing_job", resourceId: processingJob!.id, metadata: { source: "private_import" } });
        const matches = await this.createDuplicateSuggestions(tx, { organizationId: session.user.tenantId, projectId, applicationId: application!.id, candidateId, email: record.normalizedEmail, phone: record.normalizedPhone, actor: "user", actorUserId: session.user.userId });
        for (const suggestion of matches) await insertAuditEvent(tx, { eventType: "candidate.duplicate_suggested", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "candidate_duplicate_suggestion", resourceId: suggestion.id, metadata: { signal: suggestion.signal } });
        await tx.update(applicationImportRecords).set({ status: "imported", applicationId: application!.id, updatedAt: new Date() }).where(and(eq(applicationImportRecords.organizationId, session.user.tenantId), eq(applicationImportRecords.id, record.id)));
        results.push({ applicationId: application!.id, candidateId, publicReference: application!.publicReference });
      }
      await tx.update(applicationImportSessions).set({ status: "confirmed", updatedAt: new Date() }).where(and(eq(applicationImportSessions.organizationId, session.user.tenantId), eq(applicationImportSessions.id, importSessionId)));
      return { importedCount: results.length, applications: results };
    });
  }

  private async findCandidateMatches(organizationId: string, email: string | null, phone: string | null, excludeId?: string): Promise<CandidateMatch[]> {
    const found: CandidateMatch[] = [];
    if (email) {
      const rows = await this.database.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(and(eq(candidates.organizationId, organizationId), eq(candidates.normalizedEmail, email), excludeId ? sql`${candidates.id} <> ${excludeId}` : undefined)).limit(10);
      for (const row of rows) found.push({ ...row, signal: "email" });
    }
    if (phone) {
      const rows = await this.database.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(and(eq(candidates.organizationId, organizationId), eq(candidates.normalizedPhone, phone), excludeId ? sql`${candidates.id} <> ${excludeId}` : undefined)).limit(10);
      for (const row of rows) if (!found.some((entry) => entry.id === row.id && entry.signal === "phone")) found.push({ ...row, signal: "phone" });
    }
    return found;
  }

  private async createDuplicateSuggestions(executor: any, input: { organizationId: string; projectId: string; applicationId: string; candidateId: string; email: string | null; phone: string | null; actor: "system" | "user"; actorUserId?: string }) {
    const found: CandidateMatch[] = [];
    if (input.email) {
      const rows = await executor.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.organizationId, input.organizationId), eq(candidates.normalizedEmail, input.email), sql`${candidates.id} <> ${input.candidateId}`)).limit(10);
      for (const row of rows) found.push({ ...row, fullName: null, email: null, phone: null, signal: "email" });
    }
    if (input.phone) {
      const rows = await executor.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.organizationId, input.organizationId), eq(candidates.normalizedPhone, input.phone), sql`${candidates.id} <> ${input.candidateId}`)).limit(10);
      for (const row of rows) if (!found.some((entry) => entry.id === row.id && entry.signal === "phone")) found.push({ ...row, fullName: null, email: null, phone: null, signal: "phone" });
    }
    const result = [];
    for (const match of found) {
      const [suggestion] = await executor.insert(candidateDuplicateSuggestions).values({ organizationId: input.organizationId, projectId: input.projectId, applicationId: input.applicationId, candidateId: input.candidateId, possibleCandidateId: match.id, signal: match.signal }).onConflictDoNothing().returning();
      if (suggestion) result.push(suggestion);
      if (suggestion && input.actor === "system") await insertAuditEvent(executor, { eventType: "candidate.duplicate_suggested", organizationId: input.organizationId, actorType: "system", actorUserId: null, resourceType: "candidate_duplicate_suggestion", resourceId: suggestion.id, metadata: { signal: match.signal } });
    }
    return result;
  }
}

function validateAnswers(answers: Array<{ questionId: string; value: unknown }>, questions: Array<{ id: string; questionText: string; questionType: string; required: boolean; displayOrder: number; options: Array<{ value: string; label: string }> | null }>): void {
  const values = new Map(answers.map((answer) => [answer.questionId, answer.value]));
  if (values.size !== answers.length) throw new ApiError(400, "duplicate_answer", "Each application question can be answered only once.");
  for (const questionId of values.keys()) if (!questions.some((question) => question.id === questionId)) throw new ApiError(400, "invalid_answer_question", "The form includes a question that is not available.");
  for (const question of questions) {
    const present = values.has(question.id);
    if (question.required && !present) throw new ApiError(400, "required_answer_missing", "Complete every required application question.");
    if (!present) continue;
    const answer = values.get(question.id);
    if (question.required && (answer === "" || (Array.isArray(answer) && answer.length === 0))) throw new ApiError(400, "required_answer_missing", "Complete every required application question.");
    const parsed = applicationQuestionInputSchema.safeParse({ questionText: question.questionText, questionType: question.questionType, required: question.required, displayOrder: question.displayOrder, options: question.options });
    if (!parsed.success || !validateAnswerValue(parsed.data, answer)) throw new ApiError(400, "invalid_answer", "One or more answers do not match the application form.");
  }
}

function decodeBase64(value: string): Buffer {
  const normalized = value.replace(/^data:application\/pdf;base64,/i, "");
  if (normalized.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new ApiError(400, "invalid_file_data", "The resume upload is invalid.");
  const buffer = Buffer.from(normalized, "base64");
  if (!buffer.length || buffer.length > 100 * 1024 * 1024) throw new ApiError(413, "invalid_file_size", "The resume is empty or exceeds the upload limit.");
  return buffer;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === "23505") return true;
  return "cause" in error && isUniqueViolation(error.cause);
}
