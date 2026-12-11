import { and, desc, eq, isNull, max } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { candidates } from "../db/schema/candidates.ts";
import { interviewFeedbackRevisions, interviews } from "../db/schema/interviews.ts";
import { applicationShortlists } from "../db/schema/shortlists.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { createInterviewSchema, interviewFeedbackSchema, interviewScheduleSchema, type InterviewSchedule } from "../../shared/schemas/interviews.ts";

export class InterviewService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly authorization: AuthorizationService;

  constructor(database: ReturnType<typeof getDatabase> = getDatabase()) {
    this.database = database;
    this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database));
  }

  async listProject(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    return this.listWhere(session, eq(interviews.projectId, projectId));
  }

  async listApplication(session: AuthSession, applicationId: string) {
    const [application] = await this.database.select({ projectId: applications.projectId }).from(applications)
      .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    await this.authorization.requireProjectAccess(session, application.projectId, "view");
    return this.listWhere(session, eq(interviews.applicationId, applicationId));
  }

  async feedbackHistory(session: AuthSession, interviewId: string) {
    const interview = await this.findInterview(session, interviewId);
    await this.authorization.requireProjectAccess(session, interview.projectId, "view");
    return this.database.select().from(interviewFeedbackRevisions)
      .where(and(eq(interviewFeedbackRevisions.organizationId, session.user.tenantId), eq(interviewFeedbackRevisions.interviewId, interviewId)))
      .orderBy(desc(interviewFeedbackRevisions.version));
  }

  async schedule(session: AuthSession, projectId: string, rawInput: unknown) {
    const input = createInterviewSchema.parse(rawInput);
    await this.authorization.requireProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [application] = await tx.select({ id: applications.id, projectId: applications.projectId }).from(applications)
        .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, projectId), eq(applications.id, input.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!application) throw new ApiError(404, "application_not_found", "The application was not found in this project.");
      const [shortlisted] = await tx.select({ id: applicationShortlists.id }).from(applicationShortlists)
        .where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.projectId, projectId), eq(applicationShortlists.applicationId, input.applicationId), eq(applicationShortlists.isActive, true))).for("update").limit(1);
      if (!shortlisted) throw new ApiError(409, "application_not_shortlisted", "Only manager-shortlisted applications can be scheduled for an interview.");
      const schedule = scheduleValues(input);
      const [interview] = await tx.insert(interviews).values({ organizationId: session.user.tenantId, projectId, applicationId: input.applicationId, createdByUserId: session.user.userId, ...schedule }).returning();
      await insertAuditEvent(tx, { eventType: "interview.scheduled", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "interview", resourceId: interview!.id, metadata: { projectId, applicationId: input.applicationId, interviewType: input.interviewType } });
      return interview;
    });
  }

  async updateSchedule(session: AuthSession, interviewId: string, rawInput: unknown) {
    const input = interviewScheduleSchema.parse(rawInput);
    const current = await this.findInterview(session, interviewId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications)
        .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, current.projectId), eq(applications.id, current.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      const [locked] = await tx.select().from(interviews).where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      if (locked.status !== "scheduled") throw new ApiError(409, "interview_not_editable", "Only scheduled interviews can be edited.");
      const values = scheduleValues(input);
      const changedFields = (Object.keys(values) as Array<keyof typeof values>).filter((key) => {
        const before = locked[key]; const after = values[key];
        return before instanceof Date && after instanceof Date ? before.getTime() !== after.getTime() : before !== after;
      });
      if (!changedFields.length) return { ...locked, changed: false };
      const [updated] = await tx.update(interviews).set({ ...values, updatedAt: new Date() })
        .where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId))).returning();
      await insertAuditEvent(tx, { eventType: "interview.updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "interview", resourceId: interviewId, metadata: { projectId: locked.projectId, applicationId: locked.applicationId, changedFields } });
      return { ...updated!, changed: true };
    });
  }

  async complete(session: AuthSession, interviewId: string) { return this.transition(session, interviewId, "completed"); }
  async cancel(session: AuthSession, interviewId: string) { return this.transition(session, interviewId, "cancelled"); }

  async saveFeedback(session: AuthSession, interviewId: string, rawInput: unknown) {
    const feedback = interviewFeedbackSchema.parse(rawInput);
    const current = await this.findInterview(session, interviewId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications)
        .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, current.projectId), eq(applications.id, current.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      const [locked] = await tx.select().from(interviews).where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      if (locked.status !== "completed") throw new ApiError(409, "interview_feedback_unavailable", "Feedback can only be recorded for a completed interview.");
      const [lastVersion] = await tx.select({ value: max(interviewFeedbackRevisions.version) }).from(interviewFeedbackRevisions)
        .where(and(eq(interviewFeedbackRevisions.organizationId, session.user.tenantId), eq(interviewFeedbackRevisions.interviewId, interviewId)));
      const version = Number(lastVersion?.value ?? 0) + 1;
      const [revision] = await tx.insert(interviewFeedbackRevisions).values({ organizationId: session.user.tenantId, projectId: locked.projectId, applicationId: locked.applicationId, interviewId, version, feedback, createdByUserId: session.user.userId }).returning();
      await insertAuditEvent(tx, { eventType: "interview.feedback_recorded", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "interview", resourceId: interviewId, metadata: { projectId: locked.projectId, applicationId: locked.applicationId, revisionId: revision!.id, version } });
      return revision;
    });
  }

  private async transition(session: AuthSession, interviewId: string, desired: "completed" | "cancelled") {
    const current = await this.findInterview(session, interviewId);
    await this.authorization.requireProjectAccess(session, current.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [activeApplication] = await tx.select({ id: applications.id }).from(applications)
        .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, current.projectId), eq(applications.id, current.applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!activeApplication) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      const [locked] = await tx.select().from(interviews).where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId))).for("update").limit(1);
      if (!locked) throw new ApiError(404, "interview_not_found", "The interview was not found.");
      if (locked.status === desired) return { ...locked, changed: false };
      if (locked.status !== "scheduled") throw new ApiError(409, "interview_state_conflict", "This interview can no longer change state.");
      const now = new Date();
      const [updated] = await tx.update(interviews).set(desired === "completed"
        ? { status: "completed", completedAt: now, completedByUserId: session.user.userId, updatedAt: now }
        : { status: "cancelled", cancelledAt: now, cancelledByUserId: session.user.userId, updatedAt: now })
        .where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId))).returning();
      await insertAuditEvent(tx, { eventType: desired === "completed" ? "interview.completed" : "interview.cancelled", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "interview", resourceId: interviewId, metadata: { projectId: locked.projectId, applicationId: locked.applicationId } });
      return { ...updated!, changed: true };
    });
  }

  private async findInterview(session: AuthSession, interviewId: string) {
    const [interview] = await this.database.select({ id: interviews.id, projectId: interviews.projectId, applicationId: interviews.applicationId, status: interviews.status }).from(interviews)
      .innerJoin(applications, and(eq(applications.organizationId, interviews.organizationId), eq(applications.projectId, interviews.projectId), eq(applications.id, interviews.applicationId)))
      .where(and(eq(interviews.organizationId, session.user.tenantId), eq(interviews.id, interviewId), isNull(applications.deletedAt))).limit(1);
    if (!interview) throw new ApiError(404, "interview_not_found", "The interview was not found.");
    return interview;
  }

  private async listWhere(session: AuthSession, scope: ReturnType<typeof eq>) {
    const rows = await this.database.select({
      interview: interviews,
      candidateName: candidates.fullName,
      applicationStatus: applications.status,
      feedbackRevisionId: interviewFeedbackRevisions.id,
      feedbackVersion: interviewFeedbackRevisions.version,
      feedback: interviewFeedbackRevisions.feedback,
      feedbackCreatedByUserId: interviewFeedbackRevisions.createdByUserId,
      feedbackCreatedAt: interviewFeedbackRevisions.createdAt,
    }).from(interviews)
      .innerJoin(applications, and(eq(applications.organizationId, interviews.organizationId), eq(applications.projectId, interviews.projectId), eq(applications.id, interviews.applicationId)))
      .innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .leftJoin(interviewFeedbackRevisions, and(eq(interviewFeedbackRevisions.organizationId, interviews.organizationId), eq(interviewFeedbackRevisions.interviewId, interviews.id)))
      .where(and(eq(interviews.organizationId, session.user.tenantId), scope, isNull(applications.deletedAt)))
      .orderBy(desc(interviews.scheduledAt), desc(interviewFeedbackRevisions.version));
    const unique = new Map<string, (typeof rows)[number]>();
    for (const row of rows) if (!unique.has(row.interview.id)) unique.set(row.interview.id, row);
    return [...unique.values()].map((row) => ({
      ...row.interview,
      candidateName: row.candidateName,
      applicationStatus: row.applicationStatus,
      latestFeedback: row.feedbackRevisionId ? { id: row.feedbackRevisionId, version: row.feedbackVersion, feedback: row.feedback, createdByUserId: row.feedbackCreatedByUserId, createdAt: row.feedbackCreatedAt } : null,
    }));
  }
}

function scheduleValues(input: InterviewSchedule) {
  return {
    interviewType: input.interviewType,
    scheduledAt: new Date(input.scheduledAt),
    location: input.location || null,
    meetingLink: input.meetingLink || null,
    interviewerName: input.interviewerName,
    interviewerEmail: input.interviewerEmail || null,
    instructions: input.instructions || null,
  };
}
