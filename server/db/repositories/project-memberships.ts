import { and, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { ProjectMembershipRepository, ProjectRoleGrantRepository } from "../../auth/types.ts";
import { getDatabase } from "../client.ts";
import { organizationMemberships } from "../schema/memberships.ts";
import { organizations } from "../schema/organizations.ts";
import { projectMemberships } from "../schema/project-memberships.ts";
import { recruitmentProjects } from "../schema/projects.ts";
import { users } from "../schema/users.ts";

export class PostgresProjectMembershipRepository implements ProjectMembershipRepository, ProjectRoleGrantRepository {
  private readonly database: ReturnType<typeof getDatabase>;

  constructor(database = getDatabase()) { this.database = database; }

  async findMembership(input: { tenantId: string; projectId: string; userId: string }) {
    const [row] = await this.database.select({
      tenantId: projectMemberships.organizationId,
      projectId: projectMemberships.projectId,
      userId: projectMemberships.userId,
      role: projectMemberships.role,
    }).from(projectMemberships)
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, projectMemberships.organizationId), eq(recruitmentProjects.id, projectMemberships.projectId)))
      .innerJoin(organizationMemberships, and(eq(organizationMemberships.organizationId, projectMemberships.organizationId), eq(organizationMemberships.userId, projectMemberships.userId)))
      .innerJoin(organizations, eq(organizations.id, projectMemberships.organizationId))
      .innerJoin(users, eq(users.id, projectMemberships.userId))
      .where(and(
        eq(projectMemberships.organizationId, input.tenantId),
        eq(projectMemberships.projectId, input.projectId),
        isNull(recruitmentProjects.deletedAt),
        eq(projectMemberships.userId, input.userId),
        eq(projectMemberships.status, "active"),
        eq(organizationMemberships.status, "active"),
        eq(organizations.status, "active"),
        eq(users.status, "active"),
      )).limit(1);
    if (!row) return undefined;
    const permissions = row.role === "project_manager"
      ? ["view", "manage", "evaluate"] as const
      : row.role === "reviewer" ? ["view", "evaluate"] as const : ["view"] as const;
    return { tenantId: row.tenantId, projectId: row.projectId, userId: row.userId, permissions };
  }

  async canGrantRole(input: { tenantId: string; projectId: string; actorUserId: string; targetUserId: string }): Promise<boolean> {
    if (input.actorUserId === input.targetUserId) return false;
    const actorMembership = alias(organizationMemberships, "actor_membership");
    const targetMembership = alias(organizationMemberships, "target_membership");
    const actorUser = alias(users, "actor_user");
    const targetUser = alias(users, "target_user");
    const [eligible] = await this.database.select({ actorId: actorMembership.userId })
      .from(actorMembership)
      .innerJoin(recruitmentProjects, and(eq(recruitmentProjects.organizationId, actorMembership.organizationId), eq(recruitmentProjects.id, input.projectId)))
      .innerJoin(actorUser, eq(actorUser.id, actorMembership.userId))
      .innerJoin(organizations, eq(organizations.id, actorMembership.organizationId))
      .innerJoin(targetMembership, and(eq(targetMembership.organizationId, actorMembership.organizationId), eq(targetMembership.userId, input.targetUserId)))
      .innerJoin(targetUser, eq(targetUser.id, targetMembership.userId))
      .where(and(
        eq(actorMembership.organizationId, input.tenantId),
        isNull(recruitmentProjects.deletedAt),
        eq(actorMembership.userId, input.actorUserId),
        eq(actorMembership.status, "active"),
        eq(organizations.status, "active"),
        inArray(actorMembership.role, ["owner", "admin"]),
        eq(targetMembership.status, "active"),
        eq(actorUser.status, "active"),
        eq(targetUser.status, "active"),
      )).limit(1);
    return Boolean(eligible);
  }
}
