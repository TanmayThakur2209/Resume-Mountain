import { randomUUID } from "node:crypto";
import { and, count, desc, eq, ilike, inArray, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { AuditEventRepository, insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";
import { createProjectSchema, projectConfigurationSchema, projectListQuerySchema, projectStatusSchema, projectMembershipInputSchema, questionInputSchema, reorderQuestionsSchema, updateProjectSchema } from "../../shared/schemas/recruitment.ts";
import { applicationQuestions } from "../db/schema/application-data.ts";
import { projectMemberships } from "../db/schema/project-memberships.ts";
import { projectConfigurationVersions } from "../db/schema/project-configurations.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { applications } from "../db/schema/applications.ts";
import { candidates } from "../db/schema/candidates.ts";
import { organizationMemberships } from "../db/schema/memberships.ts";
import { organizations } from "../db/schema/organizations.ts";
import { users } from "../db/schema/users.ts";
import { communications } from "../db/schema/communications.ts";
import { documentProcessingJobs } from "../db/schema/application-data.ts";
import { evaluationBatchItems } from "../db/schema/evaluations.ts";
import { refreshEvaluationBatchStatus } from "./evaluation-batch-state.ts";
import { getDatabase } from "../db/client.ts";

const defaultConfiguration = {
  jobTitle: "New role", department: null, employmentType: "full_time", workArrangement: "hybrid", location: null,
  jobDescription: "", responsibilities: [], requiredQualifications: [], preferredQualifications: [],
  experienceMinimumYears: null, experienceMaximumYears: null, educationRequirements: [], applicationDeadline: null, criteria: [],
} as const;

const transitions: Record<string, readonly string[]> = {
  draft: ["active", "archived"], active: ["on_hold", "closed", "archived"], on_hold: ["active", "closed", "archived"], closed: ["archived"], archived: [],
};

export class ProjectService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly projectMemberships: PostgresProjectMembershipRepository;
  private readonly authorization: AuthorizationService;
  private readonly audit: AuditEventRepository;

  constructor(database: ReturnType<typeof getDatabase> = getDatabase()) {
    this.database = database;
    this.projectMemberships = new PostgresProjectMembershipRepository(database);
    this.authorization = new AuthorizationService(this.projectMemberships, this.projectMemberships);
    this.audit = new AuditEventRepository(database);
  }

  private async assertProjectAccess(session: AuthSession, projectId: string, permission: "view" | "manage" | "evaluate"): Promise<void> {
    await this.authorization.requireProjectAccess(session, projectId, permission);
  }

  async list(session: AuthSession, rawQuery: unknown) {
    const query = projectListQuerySchema.parse(rawQuery);
    const filters = [eq(recruitmentProjects.organizationId, session.user.tenantId), isNull(recruitmentProjects.deletedAt), eq(projectMemberships.userId, session.user.userId), eq(projectMemberships.status, "active")];
    if (query.search) filters.push(ilike(recruitmentProjects.name, `%${query.search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`));
    if (query.status) filters.push(eq(recruitmentProjects.status, query.status));
    if (query.mode) filters.push(eq(recruitmentProjects.recruitmentMode, query.mode));
    const base = this.database.select({ id: recruitmentProjects.id, name: recruitmentProjects.name, description: recruitmentProjects.description, recruitmentMode: recruitmentProjects.recruitmentMode, status: recruitmentProjects.status, configuration: recruitmentProjects.configuration, createdAt: recruitmentProjects.createdAt, updatedAt: recruitmentProjects.updatedAt })
      .from(recruitmentProjects).innerJoin(projectMemberships, and(eq(projectMemberships.organizationId, recruitmentProjects.organizationId), eq(projectMemberships.projectId, recruitmentProjects.id)))
      .where(and(...filters));
    const projects = await base.orderBy(desc(recruitmentProjects.updatedAt)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
    const [total] = await this.database.select({ total: count() }).from(recruitmentProjects)
      .innerJoin(projectMemberships, and(eq(projectMemberships.organizationId, recruitmentProjects.organizationId), eq(projectMemberships.projectId, recruitmentProjects.id))).where(and(...filters));
    const withCounts = await Promise.all(projects.map(async (project) => {
      const [applicationsCount] = await this.database.select({ value: count() }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, project.id), isNull(applications.deletedAt)));
      return { ...project, applicationCount: applicationsCount?.value ?? 0 };
    }));
    return { items: withCounts, total: total?.total ?? 0, page: query.page, pageSize: query.pageSize };
  }

  async dashboardSummary(session: AuthSession) {
    const visible = await this.database.select({ id: recruitmentProjects.id, name: recruitmentProjects.name, mode: recruitmentProjects.recruitmentMode, status: recruitmentProjects.status, updatedAt: recruitmentProjects.updatedAt }).from(recruitmentProjects)
      .innerJoin(projectMemberships, and(eq(projectMemberships.organizationId, recruitmentProjects.organizationId), eq(projectMemberships.projectId, recruitmentProjects.id)))
      .where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), isNull(recruitmentProjects.deletedAt), eq(projectMemberships.userId, session.user.userId), eq(projectMemberships.status, "active")));
    if (!visible.length) return { activeProjects: 0, totalApplications: 0, awaitingReview: 0, shortlisted: 0, recentProjects: [], recentApplications: [] };
    const ids = visible.map(project => project.id);
    const counts = await this.database.select({ status: applications.status, total: count() }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), inArray(applications.projectId, ids), isNull(applications.deletedAt))).groupBy(applications.status);
    const countByStatus = new Map(counts.map(row => [row.status, row.total]));
    const totalApplications = counts.reduce((sum, row) => sum + row.total, 0);
    const recentProjects = await Promise.all(visible.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 4).map(async project => {
      const [total] = await this.database.select({ value: count() }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, project.id), isNull(applications.deletedAt)));
      return { ...project, applicationCount: total?.value ?? 0 };
    }));
    const recentApplications = await this.database.select({ id: applications.id, status: applications.status, appliedAt: applications.appliedAt, candidateName: candidates.fullName, projectId: recruitmentProjects.id, projectName: recruitmentProjects.name })
      .from(applications).innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, applications.organizationId), eq(recruitmentProjects.id, applications.projectId)))
      .where(and(eq(applications.organizationId, session.user.tenantId), inArray(applications.projectId, ids), isNull(applications.deletedAt), isNull(recruitmentProjects.deletedAt))).orderBy(desc(applications.appliedAt)).limit(5);
    return {
      activeProjects: visible.filter(project => project.status === "active").length,
      totalApplications,
      awaitingReview: (countByStatus.get("received") ?? 0) + (countByStatus.get("in_review") ?? 0),
      shortlisted: countByStatus.get("shortlisted") ?? 0,
      recentProjects,
      recentApplications,
    };
  }

  async create(session: AuthSession, input: unknown) {
    const parsed = createProjectSchema.parse(input);
    const configuration = projectConfigurationSchema.parse({ ...defaultConfiguration, ...parsed.configuration, jobTitle: parsed.configuration?.jobTitle ?? parsed.name });
    if (session.user.role !== "owner" && session.user.role !== "admin" && session.user.role !== "manager") throw new ApiError(403, "forbidden", "Your organization role cannot create recruitment projects.");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.insert(recruitmentProjects).values({
        organizationId: session.user.tenantId, name: parsed.name, description: parsed.description, recruitmentMode: parsed.recruitmentMode,
        publicId: parsed.recruitmentMode === "public" ? randomUUID() : null, createdByUserId: session.user.userId, configuration,
      }).returning();
      if (!project) throw new ApiError(500, "project_create_failed", "The recruitment project could not be created.");
      await tx.insert(projectMemberships).values({ organizationId: session.user.tenantId, projectId: project.id, userId: session.user.userId, role: "project_manager", status: "active", assignedByUserId: session.user.userId });
      const version = await this.createConfigurationVersion(tx, project, session.user.userId);
      await insertAuditEvent(tx, { eventType: "project.created", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "recruitment_project", resourceId: project.id, metadata: { recruitmentMode: project.recruitmentMode } });
      await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version.id, metadata: { version: version.version } });
      return { ...project, configurationVersion: version.version, publicUrl: project.publicId ? `/jobs/${project.publicId}` : null };
    });
  }

  async get(session: AuthSession, projectId: string) {
    await this.assertProjectAccess(session, projectId, "view");
    const [project] = await this.database.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
    if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
    const questions = await this.database.select().from(applicationQuestions).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, project.id), sql`${applicationQuestions.archivedAt} is null`)).orderBy(applicationQuestions.displayOrder);
    const [total] = await this.database.select({ value: count() }).from(applications).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, project.id), isNull(applications.deletedAt)));
    const [version] = await this.database.select({ value: max(projectConfigurationVersions.version) }).from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, session.user.tenantId), eq(projectConfigurationVersions.projectId, project.id)));
    const [membership] = await this.database.select({ role: projectMemberships.role }).from(projectMemberships).where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, project.id), eq(projectMemberships.userId, session.user.userId), eq(projectMemberships.status, "active"))).limit(1);
    const members = await this.database.select({ id: projectMemberships.id, userId: projectMemberships.userId, role: projectMemberships.role, status: projectMemberships.status }).from(projectMemberships).where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, project.id), eq(projectMemberships.status, "active")));
    return { ...project, configuration: projectConfigurationSchema.parse(project.configuration), configurationVersion: version?.value ?? 0, questions, applicationCount: total?.value ?? 0, currentUserProjectRole: membership?.role ?? null, members };
  }

  async update(session: AuthSession, projectId: string, input: unknown) {
    const parsed = updateProjectSchema.parse(input);
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [current] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!current) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
      if (current.status === "archived" || current.status === "closed") throw new ApiError(409, "project_not_editable", "Archived or closed projects cannot be edited.");
      const configuration = parsed.configuration ?? current.configuration;
      const [updated] = await tx.update(recruitmentProjects).set({ ...(parsed.name !== undefined ? { name: parsed.name } : {}), ...(parsed.description !== undefined ? { description: parsed.description } : {}), configuration, updatedAt: new Date() })
        .where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).returning();
      let version = null;
      if (parsed.configuration) version = await this.createConfigurationVersion(tx, updated!, session.user.userId);
      if (parsed.configuration) await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version!.id, metadata: { version: version!.version } });
      const changedFields = Object.keys(parsed).filter((key) => key !== "configuration") as Array<"name" | "description">;
      if (changedFields.length) await insertAuditEvent(tx, { eventType: "project.updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "recruitment_project", resourceId: projectId, metadata: { changedFields } });
      return { ...updated, configurationVersion: version?.version };
    });
  }

  async setStatus(session: AuthSession, projectId: string, input: unknown) {
    const { status } = zStatusParse(input);
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
      let target = status;
      let previous = project.statusBeforeArchive;
      if (project.status === "archived" && status === "draft") target = previous ?? "draft";
      else if (!(transitions[project.status] ?? []).includes(status)) throw new ApiError(409, "invalid_project_transition", `Cannot change project status from ${project.status} to ${status}.`);
      if (target === "active" && project.recruitmentMode === "public") {
        const config = projectConfigurationSchema.parse(project.configuration);
        if (!config.jobDescription.trim()) throw new ApiError(400, "job_description_required", "Add a job description before publishing this public project.");
        if (!project.publicId) previous = null;
      }
      if (target === "archived") previous = project.status;
      const [updated] = await tx.update(recruitmentProjects).set({ status: target, statusBeforeArchive: target === "archived" ? previous : target === "active" ? null : project.statusBeforeArchive, publishedAt: target === "active" && project.recruitmentMode === "public" ? new Date() : project.publishedAt, updatedAt: new Date() }).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).returning();
      const eventActor = { organizationId: session.user.tenantId, actorType: "user" as const, actorUserId: session.user.userId, resourceType: "recruitment_project" as const, resourceId: projectId };
      if (target === "archived") await insertAuditEvent(tx, { eventType: "project.archived", ...eventActor, metadata: {} });
      else if (project.status === "archived") await insertAuditEvent(tx, { eventType: "project.restored", ...eventActor, metadata: {} });
      else if (target === "closed") await insertAuditEvent(tx, { eventType: "project.closed", ...eventActor, metadata: {} });
      else if (target === "active" && project.recruitmentMode === "public") await insertAuditEvent(tx, { eventType: "project.published", ...eventActor, metadata: { public: true } });
      else await insertAuditEvent(tx, { eventType: "project.updated", ...eventActor, metadata: { changedFields: ["status"] } });
      return updated;
    });
  }

  async delete(session: AuthSession, projectId: string) {
    const [known] = await this.database.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
    if (!known) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
    if (known.deletedAt) {
      await this.assertDeletedProjectManager(session, projectId);
      return { id: projectId, deleted: true, alreadyDeleted: true };
    }
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).for("update").limit(1);
      if (!project) throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
      if (project.deletedAt) return { id: projectId, deleted: true, alreadyDeleted: true };
      const [inFlight] = await tx.select({ id: communications.id }).from(communications).where(and(eq(communications.organizationId, session.user.tenantId), eq(communications.projectId, projectId), eq(communications.status, "sending"))).limit(1);
      if (inFlight) throw new ApiError(409, "communication_in_progress", "Wait for approved communication attempts to finish before deleting this project.");
      const now = new Date();
      const deletedApplications = await tx.update(applications).set({ deletedAt: now, updatedAt: now }).where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.projectId, projectId), isNull(applications.deletedAt))).returning({ id: applications.id });
      const applicationIds = deletedApplications.map(({ id }) => id);
      if (applicationIds.length) {
        await tx.update(documentProcessingJobs).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, completedAt: now, updatedAt: now }).where(and(eq(documentProcessingJobs.organizationId, session.user.tenantId), inArray(documentProcessingJobs.applicationId, applicationIds), inArray(documentProcessingJobs.status, ["queued", "processing"])));
        const cancelledItems = await tx.update(evaluationBatchItems).set({ status: "cancelled", leaseOwner: null, leaseExpiresAt: null, updatedAt: now }).where(and(eq(evaluationBatchItems.organizationId, session.user.tenantId), inArray(evaluationBatchItems.applicationId, applicationIds), inArray(evaluationBatchItems.status, ["queued", "processing", "retryable_failure"]))).returning({ batchId: evaluationBatchItems.batchId });
        for (const batchId of new Set(cancelledItems.map(row => row.batchId))) await refreshEvaluationBatchStatus(tx, session.user.tenantId, batchId);
      }
      for (const application of deletedApplications) await insertAuditEvent(tx, { eventType: "application.deleted", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "application", resourceId: application.id, metadata: { projectId } });
      await tx.update(recruitmentProjects).set({ deletedAt: now, status: "archived", publishedAt: null, updatedAt: now }).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId), isNull(recruitmentProjects.deletedAt)));
      await insertAuditEvent(tx, { eventType: "project.deleted", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "recruitment_project", resourceId: projectId, metadata: { deactivatedApplicationCount: deletedApplications.length } });
      return { id: projectId, deleted: true, alreadyDeleted: false, deactivatedApplicationCount: deletedApplications.length };
    });
  }

  private async assertDeletedProjectManager(session: AuthSession, projectId: string): Promise<void> {
    const [membership] = await this.database.select({ role: projectMemberships.role }).from(projectMemberships)
      .innerJoin(organizationMemberships, and(eq(organizationMemberships.organizationId, projectMemberships.organizationId), eq(organizationMemberships.userId, projectMemberships.userId)))
      .innerJoin(organizations, eq(organizations.id, projectMemberships.organizationId))
      .innerJoin(users, eq(users.id, projectMemberships.userId))
      .where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, projectId), eq(projectMemberships.userId, session.user.userId), eq(projectMemberships.status, "active"), eq(organizationMemberships.status, "active"), eq(organizations.status, "active"), eq(users.status, "active"))).limit(1);
    if (!membership || membership.role !== "project_manager") throw new ApiError(404, "project_not_found", "The recruitment project was not found.");
  }

  async getQuestions(session: AuthSession, projectId: string) {
    await this.assertProjectAccess(session, projectId, "view");
    return this.database.select().from(applicationQuestions).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), sql`${applicationQuestions.archivedAt} is null`)).orderBy(applicationQuestions.displayOrder);
  }

  async addQuestion(session: AuthSession, projectId: string, input: unknown) {
    const question = questionInputSchema.parse(input);
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!project || project.status === "archived" || project.status === "closed") throw new ApiError(404, "project_not_found", "The editable recruitment project was not found.");
      const [created] = await tx.insert(applicationQuestions).values({ organizationId: session.user.tenantId, projectId, questionText: question.questionText, questionType: question.questionType, required: question.required, displayOrder: question.displayOrder, options: "options" in question ? question.options ?? null : null }).returning();
      const version = await this.createConfigurationVersion(tx, project, session.user.userId);
      await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version.id, metadata: { version: version.version } });
      return created;
    });
  }

  async updateQuestion(session: AuthSession, projectId: string, questionId: string, input: unknown) {
    const question = questionInputSchema.parse(input);
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      if (!project || project.status === "archived" || project.status === "closed") throw new ApiError(404, "project_not_found", "The editable recruitment project was not found.");
      const [updated] = await tx.update(applicationQuestions).set({ questionText: question.questionText, questionType: question.questionType, required: question.required, displayOrder: question.displayOrder, options: "options" in question ? question.options ?? null : null, updatedAt: new Date() }).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), eq(applicationQuestions.id, questionId), sql`${applicationQuestions.archivedAt} is null`)).returning();
      if (!updated) throw new ApiError(404, "question_not_found", "The application question was not found.");
      const version = await this.createConfigurationVersion(tx, project, session.user.userId);
      await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version.id, metadata: { version: version.version } });
      return updated;
    });
  }

  async reorderQuestions(session: AuthSession, projectId: string, input: unknown) {
    const { questionIds } = reorderQuestionsSchema.parse(input);
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      const rows = await tx.select({ id: applicationQuestions.id }).from(applicationQuestions).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), sql`${applicationQuestions.archivedAt} is null`));
      if (!project || rows.length !== questionIds.length || new Set(questionIds).size !== questionIds.length || questionIds.some((id) => !rows.some((row) => row.id === id))) throw new ApiError(400, "invalid_question_order", "Include each active application question exactly once.");
      await tx.update(applicationQuestions).set({ displayOrder: sql`${applicationQuestions.displayOrder} + 10000` }).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), sql`${applicationQuestions.archivedAt} is null`));
      for (const [displayOrder, id] of questionIds.entries()) await tx.update(applicationQuestions).set({ displayOrder, updatedAt: new Date() }).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), eq(applicationQuestions.id, id)));
      const version = await this.createConfigurationVersion(tx, project, session.user.userId);
      await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version.id, metadata: { version: version.version } });
      return { questionIds };
    });
  }

  async archiveQuestion(session: AuthSession, projectId: string, questionId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [project] = await tx.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.organizationId, session.user.tenantId), eq(recruitmentProjects.id, projectId))).limit(1);
      const [updated] = await tx.update(applicationQuestions).set({ archivedAt: new Date(), updatedAt: new Date() }).where(and(eq(applicationQuestions.organizationId, session.user.tenantId), eq(applicationQuestions.projectId, projectId), eq(applicationQuestions.id, questionId), sql`${applicationQuestions.archivedAt} is null`)).returning();
      if (!project || !updated) throw new ApiError(404, "question_not_found", "The application question was not found.");
      const version = await this.createConfigurationVersion(tx, project, session.user.userId);
      await insertAuditEvent(tx, { eventType: "project.configuration_updated", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_configuration_version", resourceId: version.id, metadata: { version: version.version } });
      return updated;
    });
  }

  async addMember(session: AuthSession, projectId: string, input: { userId: string; role: "project_manager" | "reviewer" | "viewer" }) {
    input = projectMembershipInputSchema.parse(input);
    await this.authorization.requireProjectRoleGrant(session, projectId, input.userId);
    return this.database.transaction(async (tx) => {
      const [created] = await tx.insert(projectMemberships).values({ organizationId: session.user.tenantId, projectId, userId: input.userId, role: input.role, status: "active", assignedByUserId: session.user.userId }).returning();
      if (!created) throw new ApiError(500, "project_member_create_failed", "Project membership was not created.");
      await insertAuditEvent(tx, { eventType: "project.membership_changed", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_membership", resourceId: created.id, metadata: { action: "created", role: input.role } });
      return created;
    });
  }

  async updateMember(session: AuthSession, projectId: string, memberId: string, input: unknown) {
    const parsed = projectMembershipInputSchema.parse(input);
    await this.authorization.requireProjectRoleGrant(session, projectId, parsed.userId);
    return this.database.transaction(async (tx) => {
      const [updated] = await tx.update(projectMemberships).set({ role: parsed.role, updatedAt: new Date() }).where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, projectId), eq(projectMemberships.id, memberId), eq(projectMemberships.userId, parsed.userId), eq(projectMemberships.status, "active"))).returning();
      if (!updated) throw new ApiError(404, "project_member_not_found", "The project membership was not found.");
      await insertAuditEvent(tx, { eventType: "project.membership_changed", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_membership", resourceId: updated.id, metadata: { action: "updated", role: updated.role } });
      return updated;
    });
  }

  async removeMember(session: AuthSession, projectId: string, memberId: string) {
    await this.assertProjectAccess(session, projectId, "manage");
    const [member] = await this.database.select().from(projectMemberships).where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, projectId), eq(projectMemberships.id, memberId), eq(projectMemberships.status, "active"))).limit(1);
    if (!member) throw new ApiError(404, "project_member_not_found", "The project membership was not found.");
    await this.authorization.requireProjectRoleGrant(session, projectId, member.userId);
    return this.database.transaction(async (tx) => {
      const [updated] = await tx.update(projectMemberships).set({ status: "removed", updatedAt: new Date() }).where(and(eq(projectMemberships.organizationId, session.user.tenantId), eq(projectMemberships.projectId, projectId), eq(projectMemberships.id, memberId), eq(projectMemberships.status, "active"))).returning();
      await insertAuditEvent(tx, { eventType: "project.membership_changed", organizationId: session.user.tenantId, actorType: "user", actorUserId: session.user.userId, resourceType: "project_membership", resourceId: memberId, metadata: { action: "removed", role: member.role } });
      return updated;
    });
  }

  async publicJob(publicId: string) {
    const [project] = await this.database.select().from(recruitmentProjects).where(and(eq(recruitmentProjects.publicId, publicId), eq(recruitmentProjects.recruitmentMode, "public"), eq(recruitmentProjects.status, "active"), isNull(recruitmentProjects.deletedAt))).limit(1);
    if (!project || !project.publicId) throw new ApiError(404, "job_not_found", "This public job is unavailable.");
    const configuration = projectConfigurationSchema.parse(project.configuration);
    if (configuration.applicationDeadline && new Date(configuration.applicationDeadline) < new Date()) throw new ApiError(410, "application_closed", "Applications are no longer being accepted for this job.");
    const [version] = await this.database.select({ value: max(projectConfigurationVersions.version) }).from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, project.organizationId), eq(projectConfigurationVersions.projectId, project.id)));
    const questions = await this.database.select({ id: applicationQuestions.id, questionText: applicationQuestions.questionText, questionType: applicationQuestions.questionType, required: applicationQuestions.required, displayOrder: applicationQuestions.displayOrder, options: applicationQuestions.options }).from(applicationQuestions).where(and(eq(applicationQuestions.organizationId, project.organizationId), eq(applicationQuestions.projectId, project.id), sql`${applicationQuestions.archivedAt} is null`)).orderBy(applicationQuestions.displayOrder);
    return {
      publicId,
      name: project.name,
      recruitmentMode: project.recruitmentMode,
      configuration: {
        jobTitle: configuration.jobTitle,
        department: configuration.department,
        employmentType: configuration.employmentType,
        workArrangement: configuration.workArrangement,
        location: configuration.location,
        jobDescription: configuration.jobDescription,
        responsibilities: configuration.responsibilities,
        requiredQualifications: configuration.requiredQualifications,
        preferredQualifications: configuration.preferredQualifications,
        experienceMinimumYears: configuration.experienceMinimumYears,
        experienceMaximumYears: configuration.experienceMaximumYears,
        educationRequirements: configuration.educationRequirements,
        applicationDeadline: configuration.applicationDeadline,
      },
      configurationVersion: version?.value ?? 0,
      questions,
    };
  }

  private async createConfigurationVersion(tx: any, project: typeof recruitmentProjects.$inferSelect, userId: string) {
    const [latest] = await tx.select({ version: max(projectConfigurationVersions.version) }).from(projectConfigurationVersions).where(and(eq(projectConfigurationVersions.organizationId, project.organizationId), eq(projectConfigurationVersions.projectId, project.id)));
    const questions = await tx.select({ id: applicationQuestions.id, questionText: applicationQuestions.questionText, questionType: applicationQuestions.questionType, required: applicationQuestions.required, displayOrder: applicationQuestions.displayOrder, options: applicationQuestions.options }).from(applicationQuestions).where(and(eq(applicationQuestions.organizationId, project.organizationId), eq(applicationQuestions.projectId, project.id), sql`${applicationQuestions.archivedAt} is null`)).orderBy(applicationQuestions.displayOrder);
    const [version] = await tx.insert(projectConfigurationVersions).values({ organizationId: project.organizationId, projectId: project.id, version: Number(latest?.version ?? 0) + 1, configuration: project.configuration, questions, createdByUserId: userId }).returning();
    return version!;
  }
}

function zStatusParse(input: unknown): { status: z.infer<typeof projectStatusSchema> } {
  return z.object({ status: projectStatusSchema }).strict().parse(input);
}
