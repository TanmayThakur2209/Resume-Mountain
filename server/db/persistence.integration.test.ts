import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { test } from "node:test";
import type { AuthUser } from "../../shared/schemas/auth.ts";
import type { AuditEventInput } from "../../shared/schemas/audit.ts";
import { AuditEventRepository, AuditService, insertAuditEvent } from "../audit/service.ts";
import { AuthService } from "../auth/auth-service.ts";
import { ApiError } from "../lib/api-error.ts";
import { AuthorizationService } from "../auth/authorization-service.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { PersistedAuthIdentityRepository } from "../auth/persisted-identity.ts";
import { parseDatabaseConfig } from "./config.ts";
import { closeDatabasePool, initializeDatabase, type DatabaseClient } from "./client.ts";
import { PostgresAuthSessionStore } from "./repositories/auth-sessions.ts";
import { PostgresOrganizationMembershipRepository } from "./repositories/organization-memberships.ts";
import { PostgresProjectMembershipRepository } from "./repositories/project-memberships.ts";
import { PostgresUserRepository } from "./repositories/users.ts";
import { auditEvents, authSessions } from "./schema/persistence.ts";
import { organizationMemberships } from "./schema/memberships.ts";
import { organizations } from "./schema/organizations.ts";
import { projectMemberships } from "./schema/project-memberships.ts";
import { recruitmentProjects } from "./schema/projects.ts";
import { users } from "./schema/users.ts";

function postgresError(error: unknown, code: string, constraint?: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error) {
    const pgError = error as { code?: unknown; constraint?: unknown };
    if (pgError.code === code && (constraint === undefined || pgError.constraint === constraint)) return true;
  }
  return "cause" in error && postgresError(error.cause, code, constraint);
}

const databaseUrl = process.env.DATABASE_URL;

test("PostgreSQL persistence enforces identity, projects, sessions, audit transactions and tenant-scoped queries", {
  skip: databaseUrl ? false : "requires local PostgreSQL; set DATABASE_URL and apply db:migrate",
}, async () => {
  const client: DatabaseClient = initializeDatabase(parseDatabaseConfig());
  const rollback = new Error("rollback fixture transaction");

  try {
    await assert.rejects(client.db.transaction(async (tx) => {
      const database = tx as unknown as ReturnType<typeof import("./client.ts").getDatabase>;
      const orgA = randomUUID();
      const orgB = randomUUID();
      const userA = randomUUID();
      const userB = randomUUID();
      const userC = randomUUID();
      const projectA = randomUUID();
      const projectB = randomUUID();
      const authA = { userId: userA, tenantId: orgA, email: `owner-${userA}@example.test`, displayName: "Persistent Owner", role: "owner" as const };
      const authB = { userId: userB, tenantId: orgA, email: `manager-${userB}@example.test`, displayName: "Persistent Manager", role: "manager" as const };
      const store = new PostgresAuthSessionStore(database);
      const sessionService = new AuthSessionService(store);
      const usersRepo = new PostgresUserRepository(database);
      const membershipsRepo = new PostgresOrganizationMembershipRepository(database);
      const identityRepo = new PersistedAuthIdentityRepository(usersRepo, membershipsRepo);
      const projectRepo = new PostgresProjectMembershipRepository(database);
      const authorization = new AuthorizationService(projectRepo, projectRepo);
      const auditRepo = new AuditEventRepository(database);
      const audit = new AuditService(auditRepo, authorization);

      await tx.insert(organizations).values([
        { id: orgA, name: "Persistence Test A", slug: `rm-persist-${orgA}` },
        { id: orgB, name: "Persistence Test B", slug: `rm-persist-${orgB}` },
      ]);
      await tx.insert(users).values([
        { id: userA, email: authA.email, displayName: authA.displayName },
        { id: userB, email: authB.email, displayName: authB.displayName },
        { id: userC, email: `other-${userC}@example.test`, displayName: "Other Tenant" },
      ]);
      await tx.insert(organizationMemberships).values([
        { organizationId: orgA, userId: userA, role: "owner", status: "active" },
        { organizationId: orgB, userId: userA, role: "manager", status: "active" },
        { organizationId: orgA, userId: userB, role: "manager", status: "active" },
        { organizationId: orgB, userId: userC, role: "admin", status: "active" },
      ]);
      await tx.insert(recruitmentProjects).values([
        { id: projectA, organizationId: orgA, name: "Project A", recruitmentMode: "private", createdByUserId: userA },
        { id: projectB, organizationId: orgB, name: "Project B", recruitmentMode: "private", createdByUserId: userA },
      ]);
      await tx.insert(projectMemberships).values([
        { organizationId: orgA, projectId: projectA, userId: userA, role: "project_manager", status: "active", assignedByUserId: userB },
        { organizationId: orgA, projectId: projectA, userId: userB, role: "reviewer", status: "active", assignedByUserId: userA },
        { organizationId: orgB, projectId: projectB, userId: userA, role: "viewer", status: "active", assignedByUserId: userC },
      ]);

      const resolved = await identityRepo.resolveIdentity({ userId: userA, tenantId: orgA, email: authA.email });
      assert.deepEqual(resolved, authA);
      assert.equal(await identityRepo.resolveIdentity({ userId: userA, tenantId: orgA, email: "wrong@example.test" }), undefined);
      assert.deepEqual((await membershipsRepo.listActiveForUser(userA)).map((membership) => membership.organizationId).sort(), [orgA, orgB].sort());
      const suspendedMembership = await tx.update(organizationMemberships).set({ status: "suspended" }).where(eq(organizationMemberships.organizationId, orgA));
      assert.ok(suspendedMembership);
      assert.equal(await identityRepo.resolveIdentity({ userId: userA, tenantId: orgA, email: authA.email }), undefined);
      await tx.update(organizationMemberships).set({ status: "active" }).where(eq(organizationMemberships.organizationId, orgA));

      const membershipA = await projectRepo.findMembership({ tenantId: orgA, projectId: projectA, userId: userA });
      assert.deepEqual(membershipA?.permissions, ["view", "manage", "evaluate"]);
      assert.equal(await projectRepo.findMembership({ tenantId: orgA, projectId: projectB, userId: userA }), undefined);
      assert.equal(await projectRepo.findMembership({ tenantId: orgA, projectId: projectA, userId: userC }), undefined);
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userA, targetUserId: userB }), true);
      await tx.update(organizations).set({ status: "suspended" }).where(eq(organizations.id, orgA));
      assert.equal(await projectRepo.findMembership({ tenantId: orgA, projectId: projectA, userId: userA }), undefined, "suspended organizations deny project access");
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userA, targetUserId: userB }), false, "suspended organizations cannot grant project roles");
      await tx.update(organizations).set({ status: "active" }).where(eq(organizations.id, orgA));
      await tx.update(users).set({ status: "suspended" }).where(eq(users.id, userB));
      assert.equal(await projectRepo.findMembership({ tenantId: orgA, projectId: projectA, userId: userB }), undefined, "inactive users cannot access project membership");
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userA, targetUserId: userB }), false, "inactive users cannot receive project grants");
      await tx.update(users).set({ status: "active" }).where(eq(users.id, userB));
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userB, targetUserId: userA }), false);
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userA, targetUserId: userA }), false);
      assert.equal(await projectRepo.canGrantRole({ tenantId: orgA, projectId: projectA, actorUserId: userA, targetUserId: userC }), false);

      const localProvider = { authenticate: async (credentials: { email: string; password: string }) => credentials.email === authA.email ? ({ ...authA, role: "manager" as const }) : undefined };
      const authService = new AuthService(localProvider, sessionService, identityRepo, audit);
      const login = await authService.login({ email: authA.email, password: "ignored-by-fixture" });
      assert.ok(login);
      assert.equal(login.session.user.role, "owner", "database membership role replaces the local provider's configured role");
      assert.equal(JSON.stringify(login).includes(login.token), true, "raw token exists only in the service return value for cookie issuance");
      const digest = createHash("sha256").update(login.token, "utf8").digest("hex");
      const [persisted] = await tx.select({ tokenDigest: authSessions.tokenDigest }).from(authSessions).where(eq(authSessions.id, login.session.sessionId));
      assert.equal(persisted?.tokenDigest, digest);
      assert.notEqual(persisted?.tokenDigest, login.token);
      assert.equal((await sessionService.find(login.token))?.sessionId, login.session.sessionId);

      await tx.update(organizationMemberships).set({ role: "manager" }).where(and(eq(organizationMemberships.organizationId, orgA), eq(organizationMemberships.userId, userA)));
      assert.equal((await sessionService.find(login.token))?.user.role, "manager", "current session authorization reads the current persisted membership role");
      await tx.update(organizationMemberships).set({ role: "owner" }).where(and(eq(organizationMemberships.organizationId, orgA), eq(organizationMemberships.userId, userA)));

      const failedLogin = await authService.login({ email: "unknown@example.test", password: "ignored" });
      assert.equal(failedLogin, undefined);
      const queryOwner: AuthUser = authA;
      const querySession = { ...login.session, user: queryOwner };
      const firstPage = await audit.query(querySession, { page: 1, pageSize: 1 });
      assert.equal(firstPage.events.length, 1);
      assert.ok(firstPage.total >= 1);
      assert.equal(firstPage.events[0]?.organizationId, orgA);
      const logins = await audit.query(querySession, { eventType: "auth.login_succeeded", pageSize: 100 });
      assert.equal(logins.total, 1);
      assert.deepEqual(logins.events, [...logins.events].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime() || b.id.localeCompare(a.id)));
      assert.throws(() => audit.query({ ...querySession, user: authB }, { page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 403);

      const successEvent: AuditEventInput = {
        eventType: "auth.login_succeeded", organizationId: orgA, actorType: "user", actorUserId: userA,
        resourceType: "auth_session", resourceId: login.session.sessionId, metadata: { provider: "local-development" },
      };
      await assert.rejects(tx.transaction(async (savepoint) => {
        await insertAuditEvent(savepoint, successEvent);
        throw rollback;
      }), (error: unknown) => error === rollback);
      await assert.rejects(tx.transaction(async (savepoint) => {
        await savepoint.update(auditEvents).set({ requestId: "tamper" }).where(eq(auditEvents.resourceId, login.session.sessionId));
      }), (error: unknown) => postgresError(error, "55000"));
      await assert.rejects(tx.transaction(async (savepoint) => {
        await savepoint.delete(auditEvents).where(eq(auditEvents.resourceId, login.session.sessionId));
      }), (error: unknown) => postgresError(error, "55000"));

      const crossTenantActor = { ...successEvent, actorUserId: userC };
      await assert.rejects(tx.transaction(async (savepoint) => insertAuditEvent(savepoint, crossTenantActor)), (error: unknown) => postgresError(error, "23503", "audit_events_actor_membership_fk"));
      const otherSession = await sessionService.create({ userId: userA, tenantId: orgB, email: authA.email, displayName: authA.displayName, role: "manager" });
      const crossTenantResource = { ...successEvent, resourceId: otherSession.session.sessionId };
      await assert.rejects(tx.transaction(async (savepoint) => insertAuditEvent(savepoint, crossTenantResource)), (error: unknown) => postgresError(error, "23503"));

      const wrongActor = { ...successEvent, actorUserId: userC };
      const rollbackSession = { ...login.session, sessionId: randomUUID() };
      const wrongActorDigest = "e".repeat(64);
      await assert.rejects(store.set(wrongActorDigest, rollbackSession, wrongActor), (error: unknown) => postgresError(error, "23503"));
      const rolledBackSession = await tx.select().from(authSessions).where(eq(authSessions.id, rollbackSession.sessionId));
      assert.equal(rolledBackSession.length, 0, "failed audit insert rolls back its session row");

      await authService.logout(login.token);
      assert.equal(await sessionService.find(login.token), undefined);
      const loggedOut = await audit.query(querySession, { eventType: "auth.logout", pageSize: 10 });
      assert.equal(loggedOut.total, 1);

      const revokeOne = await sessionService.create(authA);
      const revokeTwo = await sessionService.create(authA);
      assert.equal(await sessionService.revokeAll(login.session), 2);
      assert.equal(await sessionService.find(revokeOne.token), undefined);
      assert.equal(await sessionService.find(revokeTwo.token), undefined);
      assert.equal((await audit.query(querySession, { eventType: "auth.session_revoked", pageSize: 10 })).total, 2);

      const shortSessions = new AuthSessionService(store, 100);
      const expiring = await shortSessions.create(authA);
      await new Promise((resolve) => setTimeout(resolve, 150));
      assert.equal(await shortSessions.find(expiring.token), undefined);
      // Do not run global expiry cleanup from this fixture: the local developer
      // database can contain unrelated expired sessions that the cleanup would delete.

      const directAuditInvalid = { ...successEvent, metadata: { provider: "local-development", token: login.token } };
      await assert.rejects(audit.record(directAuditInvalid as AuditEventInput));
      throw rollback;
    }), (error: unknown) => error === rollback);
  } finally {
    await closeDatabasePool();
  }
});
