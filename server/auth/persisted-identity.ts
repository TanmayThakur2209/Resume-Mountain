import type { AuthUser } from "../../shared/schemas/auth.ts";
import type { AuthIdentityRepository } from "./types.ts";
import { PostgresOrganizationMembershipRepository } from "../db/repositories/organization-memberships.ts";
import { PostgresUserRepository } from "../db/repositories/users.ts";

export class PersistedAuthIdentityRepository implements AuthIdentityRepository {
  private readonly users: PostgresUserRepository;
  private readonly memberships: PostgresOrganizationMembershipRepository;

  constructor(
    users = new PostgresUserRepository(),
    memberships = new PostgresOrganizationMembershipRepository(),
  ) {
    this.users = users;
    this.memberships = memberships;
  }

  async resolveIdentity(input: Pick<AuthUser, "userId" | "tenantId" | "email">): Promise<AuthUser | undefined> {
    const user = await this.users.findActiveByIdAndEmail({ userId: input.userId, email: input.email });
    if (!user) return undefined;
    const membership = await this.memberships.findActive({ organizationId: input.tenantId, userId: user.id });
    if (!membership) return undefined;
    return { userId: user.id, tenantId: membership.organizationId, email: user.email, displayName: user.displayName, role: membership.role };
  }
}
