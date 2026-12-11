import { and, eq, gt, inArray, isNull, lt } from "drizzle-orm";
import type { AuthSession, AuthSessionStore } from "../../auth/types.ts";
import type { AuthRole } from "../../../shared/schemas/auth.ts";
import type { AuditEventInput } from "../../../shared/schemas/audit.ts";
import { insertAuditEvent } from "../../audit/service.ts";
import { ApiError } from "../../lib/api-error.ts";
import { getDatabase } from "../client.ts";
import { authSessions } from "../schema/persistence.ts";
import { organizationMemberships } from "../schema/memberships.ts";
import { organizations } from "../schema/organizations.ts";
import { users } from "../schema/users.ts";

type SessionQueryExecutor = Pick<ReturnType<typeof getDatabase>, "select">;
interface SessionQueryRow { id: string; organizationId: string; userId: string; email: string; displayName: string; role: AuthRole; createdAt: Date; expiresAt: Date }

function sessionQuery(executor: SessionQueryExecutor, tokenDigest: string, now = new Date()) {
  return executor.select({
    id: authSessions.id,
    organizationId: authSessions.organizationId,
    userId: users.id,
    email: users.email,
    displayName: users.displayName,
    role: organizationMemberships.role,
    createdAt: authSessions.createdAt,
    expiresAt: authSessions.expiresAt,
  }).from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .innerJoin(organizationMemberships, and(eq(organizationMemberships.organizationId, authSessions.organizationId), eq(organizationMemberships.userId, authSessions.userId)))
    .innerJoin(organizations, eq(organizations.id, authSessions.organizationId))
    .where(and(
      eq(authSessions.tokenDigest, tokenDigest),
      isNull(authSessions.revokedAt),
      gt(authSessions.expiresAt, now),
      eq(users.status, "active"),
      eq(organizationMemberships.status, "active"),
      eq(organizations.status, "active"),
    )).limit(1);
}

function toSession(row: SessionQueryRow): AuthSession {
  return {
    sessionId: row.id,
    user: { userId: row.userId, tenantId: row.organizationId, email: row.email, displayName: row.displayName, role: row.role },
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
  };
}

export class PostgresAuthSessionStore implements AuthSessionStore {
  private readonly database: ReturnType<typeof getDatabase>;

  constructor(database = getDatabase()) { this.database = database; }

  async get(tokenDigest: string): Promise<AuthSession | undefined> {
    const [row] = await sessionQuery(this.database, tokenDigest);
    return row ? toSession(row) : undefined;
  }

  async set(tokenDigest: string, session: AuthSession, auditEvent?: AuditEventInput): Promise<void> {
    await this.database.transaction(async (tx) => {
      const [membership] = await tx.select({ userId: users.id }).from(users)
        .innerJoin(organizationMemberships, and(eq(organizationMemberships.userId, users.id), eq(organizationMemberships.organizationId, session.user.tenantId)))
        .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
        .where(and(eq(users.id, session.user.userId), eq(users.status, "active"), eq(organizationMemberships.status, "active"), eq(organizations.status, "active")))
        .limit(1);
      if (!membership) throw new ApiError(403, "identity_not_authorized", "An active organization membership is required to sign in.");
      await tx.insert(authSessions).values({
        id: session.sessionId,
        organizationId: session.user.tenantId,
        userId: session.user.userId,
        tokenDigest,
        createdAt: new Date(session.createdAt),
        expiresAt: new Date(session.expiresAt),
      });
      if (auditEvent) await insertAuditEvent(tx, auditEvent);
    });
  }

  async delete(tokenDigest: string, auditEvent?: AuditEventInput): Promise<void> {
    await this.database.transaction(async (tx) => {
      const [revoked] = await tx.update(authSessions).set({ revokedAt: new Date() })
        .where(and(eq(authSessions.tokenDigest, tokenDigest), isNull(authSessions.revokedAt)))
        .returning({ sessionId: authSessions.id });
      if (revoked && auditEvent) await insertAuditEvent(tx, auditEvent);
    });
  }

  async revokeAll(tenantId: string, userId: string, auditEvent?: (session: AuthSession) => AuditEventInput): Promise<number> {
    return this.database.transaction(async (tx) => {
      const activeRows = await tx.select({ tokenDigest: authSessions.tokenDigest }).from(authSessions).where(and(
        eq(authSessions.organizationId, tenantId), eq(authSessions.userId, userId), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, new Date()),
      ));
      const sessions: AuthSession[] = [];
      for (const row of activeRows) {
        const [sessionRow] = await sessionQuery(tx, row.tokenDigest);
        if (sessionRow) sessions.push(toSession(sessionRow));
      }
      if (activeRows.length > 0) {
        await tx.update(authSessions).set({ revokedAt: new Date() }).where(inArray(authSessions.tokenDigest, activeRows.map((row) => row.tokenDigest)));
      }
      for (const session of sessions) if (auditEvent) await insertAuditEvent(tx, auditEvent(session));
      return sessions.length;
    });
  }

  async cleanupExpired(before: Date, limit: number): Promise<number> {
    return this.database.transaction(async (tx) => {
      const expired = await tx.select({ id: authSessions.id }).from(authSessions).where(lt(authSessions.expiresAt, before)).limit(limit);
      if (expired.length === 0) return 0;
      const ids = expired.map((row) => row.id);
      await tx.delete(authSessions).where(inArray(authSessions.id, ids));
      return ids.length;
    });
  }
}
