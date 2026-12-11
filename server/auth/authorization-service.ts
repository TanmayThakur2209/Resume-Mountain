import type { AuthSession, ProjectMembershipRepository, ProjectPermission, ProjectRoleGrantRepository, TenantContext } from "./types.ts";
import { ApiError } from "../lib/api-error.ts";

const roleHierarchy = {
  owner: ["owner", "admin", "manager"],
  admin: ["admin", "manager"],
  manager: ["manager"],
} as const;

export class AuthorizationService {
  private readonly projectMemberships: ProjectMembershipRepository;
  private readonly projectRoleGrants?: ProjectRoleGrantRepository;

  constructor(projectMemberships: ProjectMembershipRepository, projectRoleGrants?: ProjectRoleGrantRepository) {
    this.projectMemberships = projectMemberships;
    this.projectRoleGrants = projectRoleGrants;
  }

  requireRole(session: AuthSession, allowedRoles: readonly AuthSession["user"]["role"][]): void {
    const inheritedRoles: readonly string[] = roleHierarchy[session.user.role];
    if (!allowedRoles.some((role) => inheritedRoles.includes(role))) {
      throw new ApiError(403, "forbidden", "Your role does not allow this action.");
    }
  }

  requireTenantAccess(session: AuthSession, requestedTenantId?: string): TenantContext {
    if (requestedTenantId !== undefined && requestedTenantId !== session.user.tenantId) {
      throw new ApiError(403, "forbidden", "You cannot access resources in another organization.");
    }
    return {
      tenantId: session.user.tenantId,
      userId: session.user.userId,
      role: session.user.role,
    };
  }

  async requireProjectAccess(
    session: AuthSession,
    projectId: string,
    permission: ProjectPermission,
  ): Promise<void> {
    const membership = await this.projectMemberships.findMembership({
      tenantId: session.user.tenantId,
      projectId,
      userId: session.user.userId,
    });
    if (!membership || membership.tenantId !== session.user.tenantId || membership.userId !== session.user.userId) {
      throw new ApiError(403, "forbidden", "You are not a member of this recruitment project.");
    }
    if (!membership.permissions.includes(permission)) {
      throw new ApiError(403, "forbidden", "You do not have the required permission for this recruitment project.");
    }
  }

  async requireProjectRoleGrant(session: AuthSession, projectId: string, targetUserId: string): Promise<void> {
    if (session.user.role !== "owner" && session.user.role !== "admin") {
      throw new ApiError(403, "forbidden", "Only organization owners or admins can assign project roles.");
    }
    if (session.user.userId === targetUserId) {
      throw new ApiError(403, "forbidden", "You cannot assign a project role to yourself.");
    }
    if (!this.projectRoleGrants || !(await this.projectRoleGrants.canGrantRole({
      tenantId: session.user.tenantId,
      projectId,
      actorUserId: session.user.userId,
      targetUserId,
    }))) {
      throw new ApiError(403, "forbidden", "Project role assignment is not authorized.");
    }
  }
}
