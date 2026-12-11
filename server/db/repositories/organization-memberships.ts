import { and, eq } from "drizzle-orm";
import { getDatabase } from "../client.ts";
import { organizationMemberships } from "../schema/memberships.ts";
import { organizations } from "../schema/organizations.ts";
import { users } from "../schema/users.ts";

export class PostgresOrganizationMembershipRepository {
  private readonly database: ReturnType<typeof getDatabase>;

  constructor(database = getDatabase()) { this.database = database; }

  async findActive(input: { organizationId: string; userId: string }) {
    const [membership] = await this.database.select({ organizationId: organizationMemberships.organizationId, userId: organizationMemberships.userId, role: organizationMemberships.role })
      .from(organizationMemberships)
      .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .where(and(
        eq(organizationMemberships.organizationId, input.organizationId),
        eq(organizationMemberships.userId, input.userId),
        eq(organizationMemberships.status, "active"),
        eq(organizations.status, "active"),
        eq(users.status, "active"),
      )).limit(1);
    return membership;
  }

  async listActiveForUser(userId: string) {
    return this.database.select({ organizationId: organizationMemberships.organizationId, role: organizationMemberships.role })
      .from(organizationMemberships)
      .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .where(and(
        eq(organizationMemberships.userId, userId),
        eq(organizationMemberships.status, "active"),
        eq(organizations.status, "active"),
        eq(users.status, "active"),
      ))
      .orderBy(organizationMemberships.organizationId);
  }
}
