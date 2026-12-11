import { and, count, eq, or } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.ts";
import { users } from "./schema/users.ts";
import { organizations } from "./schema/organizations.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { insertAuditEvent } from "../audit/service.ts";
import type { AuthRole } from "../../shared/schemas/auth.ts";

export interface LocalSeedInput {
  userId: string;
  organizationId: string;
  email: string;
  displayName: string;
  role: AuthRole;
  organizationName: string;
  organizationSlug: string;
}

export type SeedDatabase = NodePgDatabase<typeof schema>;

export async function seedLocalDevelopmentIdentity(database: SeedDatabase, input: LocalSeedInput): Promise<"created" | "already_seeded"> {
  return database.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(or(eq(users.id, input.userId), eq(users.email, input.email.toLowerCase()))).limit(1);
    const [organization] = await tx.select().from(organizations).where(or(eq(organizations.id, input.organizationId), eq(organizations.slug, input.organizationSlug))).limit(1);
    if (user && organization) {
      const [membership] = await tx.select().from(organizationMemberships).where(and(
        eq(organizationMemberships.organizationId, organization.id), eq(organizationMemberships.userId, user.id),
      )).limit(1);
      const exactMatch = user.id === input.userId && user.email === input.email.toLowerCase() && user.displayName === input.displayName && user.status === "active"
        && organization.id === input.organizationId && organization.slug === input.organizationSlug && organization.name === input.organizationName && organization.status === "active"
        && membership?.status === "active" && membership.role === input.role;
      if (exactMatch) return "already_seeded";
      throw new Error("Local identity or organization already exists with different persisted values; bootstrap will not modify it.");
    }

    const [userCount] = await tx.select({ value: count() }).from(users);
    const [organizationCount] = await tx.select({ value: count() }).from(organizations);
    if (user || organization || userCount?.value !== 0 || organizationCount?.value !== 0) {
      throw new Error("Local bootstrap only creates the first identity in an empty database. Existing accounts and organizations are never granted or changed roles.");
    }

    await tx.insert(users).values({ id: input.userId, email: input.email.toLowerCase(), displayName: input.displayName });
    await tx.insert(organizations).values({ id: input.organizationId, name: input.organizationName, slug: input.organizationSlug });
    const [membership] = await tx.insert(organizationMemberships).values({
      organizationId: input.organizationId,
      userId: input.userId,
      role: input.role,
      status: "active",
    }).returning({ id: organizationMemberships.id });
    if (!membership) throw new Error("Local organization membership was not created.");
    await insertAuditEvent(tx, {
      eventType: "organization.membership_created",
      organizationId: input.organizationId,
      actorType: "user",
      actorUserId: input.userId,
      resourceType: "organization_membership",
      resourceId: membership.id,
      metadata: { role: input.role },
    });
    return "created";
  });
}
