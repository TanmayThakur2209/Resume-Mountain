import { and, desc, eq, isNull } from "drizzle-orm";
import type { AuthSession } from "../auth/types.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { PostgresProjectMembershipRepository } from "../db/repositories/project-memberships.ts";
import { getDatabase } from "../db/client.ts";
import { applications } from "../db/schema/applications.ts";
import { candidates } from "../db/schema/candidates.ts";
import { evaluationRuns } from "../db/schema/evaluations.ts";
import { recruitmentProjects } from "../db/schema/projects.ts";
import { applicationShortlists } from "../db/schema/shortlists.ts";
import { insertAuditEvent } from "../audit/service.ts";
import { ApiError } from "../lib/api-error.ts";

export class ShortlistService {
  private readonly database: ReturnType<typeof getDatabase>;
  private readonly authorization: AuthorizationService;

  constructor(database: ReturnType<typeof getDatabase> = getDatabase()) {
    this.database = database;
    this.authorization = new AuthorizationService(new PostgresProjectMembershipRepository(database));
  }

  async list(session: AuthSession, projectId: string) {
    await this.authorization.requireProjectAccess(session, projectId, "view");
    const rows = await this.database.select({
      shortlistId: applicationShortlists.id,
      applicationId: applications.id,
      projectId: applications.projectId,
      projectName: recruitmentProjects.name,
      candidateName: candidates.fullName,
      applicationStatus: applications.status,
      source: applications.source,
      appliedAt: applications.appliedAt,
      shortlistedAt: applicationShortlists.addedAt,
      runId: evaluationRuns.id,
      evaluationResult: evaluationRuns.result,
      evaluationProfileVersion: evaluationRuns.profileVersion,
      evaluationCreatedAt: evaluationRuns.createdAt,
    }).from(applicationShortlists)
      .innerJoin(applications, and(eq(applications.organizationId, applicationShortlists.organizationId), eq(applications.projectId, applicationShortlists.projectId), eq(applications.id, applicationShortlists.applicationId)))
      .innerJoin(candidates, and(eq(candidates.organizationId, applications.organizationId), eq(candidates.id, applications.candidateId)))
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, applications.organizationId), eq(recruitmentProjects.id, applications.projectId)))
      .leftJoin(evaluationRuns, and(eq(evaluationRuns.organizationId, applications.organizationId), eq(evaluationRuns.projectId, applications.projectId), eq(evaluationRuns.applicationId, applications.id)))
      .where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.projectId, projectId), eq(applicationShortlists.isActive, true), isNull(applications.deletedAt), isNull(recruitmentProjects.deletedAt)))
      .orderBy(desc(applicationShortlists.addedAt), desc(evaluationRuns.createdAt));

    const unique = new Map<string, (typeof rows)[number]>();
    for (const row of rows) if (!unique.has(row.applicationId)) unique.set(row.applicationId, row);
    return [...unique.values()].map(({ runId, evaluationResult, evaluationProfileVersion, evaluationCreatedAt, ...row }) => {
      const result = evaluationResult && typeof evaluationResult === "object" ? evaluationResult as { calculatedScore?: unknown } : null;
      const score = typeof result?.calculatedScore === "number" ? result.calculatedScore : null;
      return { ...row, latestEvaluation: runId ? { runId, calculatedScore: score, profileVersion: evaluationProfileVersion, createdAt: evaluationCreatedAt } : null };
    });
  }

  async status(session: AuthSession, applicationId: string) {
    const application = await this.findApplication(session, applicationId);
    await this.authorization.requireProjectAccess(session, application.projectId, "view");
    const [row] = await this.database.select().from(applicationShortlists).where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.applicationId, applicationId))).limit(1);
    return { shortlisted: row?.isActive ?? false, addedAt: row?.isActive ? row.addedAt : null, membershipId: row?.id ?? null };
  }

  async add(session: AuthSession, applicationId: string) { return this.setMembership(session, applicationId, true); }
  async remove(session: AuthSession, applicationId: string) { return this.setMembership(session, applicationId, false); }

  private async findApplication(session: AuthSession, applicationId: string) {
    const [application] = await this.database.select({ id: applications.id, projectId: applications.projectId }).from(applications)
      .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).limit(1);
    if (!application) throw new ApiError(404, "application_not_found", "The application was not found.");
    return application;
  }

  private async setMembership(session: AuthSession, applicationId: string, desired: boolean) {
    const application = await this.findApplication(session, applicationId);
    await this.authorization.requireProjectAccess(session, application.projectId, "manage");
    return this.database.transaction(async (tx) => {
      const [lockedApplication] = await tx.select({ id: applications.id, projectId: applications.projectId }).from(applications)
        .where(and(eq(applications.organizationId, session.user.tenantId), eq(applications.id, applicationId), isNull(applications.deletedAt))).for("update").limit(1);
      if (!lockedApplication) throw new ApiError(404, "application_not_found", "The application was not found.");
      const [existing] = await tx.select().from(applicationShortlists)
        .where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.applicationId, applicationId))).for("update").limit(1);
      if (existing?.isActive === desired) return { shortlisted: desired, changed: false, membershipId: existing.id };
      if (!desired && !existing) return { shortlisted: false, changed: false, membershipId: null };
      const now = new Date();
      let row: typeof applicationShortlists.$inferSelect;
      if (desired && existing) {
        [row] = await tx.update(applicationShortlists).set({ isActive: true, addedByUserId: session.user.userId, addedAt: now, removedByUserId: null, removedAt: null })
          .where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.id, existing.id))).returning();
      } else if (desired) {
        [row] = await tx.insert(applicationShortlists).values({ organizationId: session.user.tenantId, projectId: lockedApplication.projectId, applicationId, addedByUserId: session.user.userId, addedAt: now }).returning();
      } else {
        [row] = await tx.update(applicationShortlists).set({ isActive: false, removedByUserId: session.user.userId, removedAt: now })
          .where(and(eq(applicationShortlists.organizationId, session.user.tenantId), eq(applicationShortlists.id, existing!.id))).returning();
      }
      await insertAuditEvent(tx, {
        eventType: desired ? "application.shortlist_added" : "application.shortlist_removed",
        organizationId: session.user.tenantId,
        actorType: "user",
        actorUserId: session.user.userId,
        resourceType: "application_shortlist",
        resourceId: row!.id,
        metadata: { applicationId, projectId: lockedApplication.projectId },
      });
      return { shortlisted: desired, changed: true, membershipId: row!.id };
    });
  }
}
