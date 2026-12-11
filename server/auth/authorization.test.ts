import assert from "node:assert/strict";
import { test } from "node:test";
import type { AuthSession, ProjectMembership, ProjectMembershipRepository, ProjectRoleGrantRepository } from "./types.ts";
import { AuthorizationService } from "./authorization-service.ts";
import { ApiError } from "../lib/api-error.ts";

const session: AuthSession = {
  sessionId: "session-1",
  user: { userId: "manager-1", tenantId: "tenant-a", email: "manager@example.test", displayName: "Manager", role: "manager" },
  createdAt: 1,
  expiresAt: 100,
};

class FixtureMemberships implements ProjectMembershipRepository {
  private readonly memberships: readonly ProjectMembership[];

  constructor(memberships: readonly ProjectMembership[]) {
    this.memberships = memberships;
  }

  async findMembership(input: { tenantId: string; projectId: string; userId: string }) {
    return this.memberships.find((membership) =>
      membership.tenantId === input.tenantId && membership.projectId === input.projectId && membership.userId === input.userId,
    );
  }
}

class FixtureRoleGrants implements ProjectRoleGrantRepository {
  async canGrantRole(input: { actorUserId: string; targetUserId: string }) {
    return input.actorUserId === "owner-1" && input.targetUserId === "manager-2";
  }
}

test("role guard accepts permitted managers and rejects insufficient roles", () => {
  const authorization = new AuthorizationService(new FixtureMemberships([]));
  assert.doesNotThrow(() => authorization.requireRole(session, ["manager"]));
  assert.throws(() => authorization.requireRole(session, ["admin", "owner"]), (error: unknown) => error instanceof ApiError && error.status === 403);
});

test("tenant context is derived from the authenticated session and rejects client tenant overrides", () => {
  const authorization = new AuthorizationService(new FixtureMemberships([]));
  assert.deepEqual(authorization.requireTenantAccess(session), { tenantId: "tenant-a", userId: "manager-1", role: "manager" });
  assert.throws(() => authorization.requireTenantAccess(session, "tenant-b"), (error: unknown) => error instanceof ApiError && error.status === 403);
});

test("project guard denies non-members and cross-tenant memberships", async () => {
  const authorization = new AuthorizationService(new FixtureMemberships([
    { tenantId: "tenant-b", projectId: "project-1", userId: "manager-1", permissions: ["view", "evaluate"] },
  ]));
  await assert.rejects(authorization.requireProjectAccess(session, "project-1", "view"), (error: unknown) => error instanceof ApiError && error.status === 403);
  await assert.rejects(authorization.requireProjectAccess(session, "unknown", "view"), (error: unknown) => error instanceof ApiError && error.status === 403);
});

test("project guard accepts a membership with the required project permission", async () => {
  const authorization = new AuthorizationService(new FixtureMemberships([
    { tenantId: "tenant-a", projectId: "project-1", userId: "manager-1", permissions: ["view", "evaluate"] },
  ]));
  await authorization.requireProjectAccess(session, "project-1", "evaluate");
  await assert.rejects(authorization.requireProjectAccess(session, "project-1", "manage"), (error: unknown) => error instanceof ApiError && error.status === 403);
});

test("project role grants require an owner/admin, another active user and the persisted tenant/project grant check", async () => {
  const ownerSession: AuthSession = { ...session, user: { ...session.user, userId: "owner-1", role: "owner" } };
  const authorization = new AuthorizationService(new FixtureMemberships([]), new FixtureRoleGrants());
  await authorization.requireProjectRoleGrant(ownerSession, "project-1", "manager-2");
  await assert.rejects(authorization.requireProjectRoleGrant(session, "project-1", "manager-2"), (error: unknown) => error instanceof ApiError && error.status === 403);
  await assert.rejects(authorization.requireProjectRoleGrant(ownerSession, "project-1", "owner-1"), (error: unknown) => error instanceof ApiError && error.status === 403);
  await assert.rejects(authorization.requireProjectRoleGrant(ownerSession, "project-1", "other"), (error: unknown) => error instanceof ApiError && error.status === 403);
});
