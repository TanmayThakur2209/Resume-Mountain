import type { AuthRole, AuthUser } from "../../shared/schemas/auth.ts";
import type { AuditEventInput } from "../../shared/schemas/audit.ts";

export interface AuthSession {
  sessionId: string;
  user: AuthUser;
  createdAt: number;
  expiresAt: number;
}

export interface AuthenticatedIdentity extends AuthUser {
  sessionId: string;
}

export interface AuthProvider {
  authenticate(credentials: { email: string; password: string }): Promise<AuthUser | undefined>;
}

export interface AuthSessionStore {
  get(tokenDigest: string): Promise<AuthSession | undefined>;
  set(tokenDigest: string, session: AuthSession, auditEvent?: AuditEventInput): Promise<void>;
  delete(tokenDigest: string, auditEvent?: AuditEventInput): Promise<void>;
  revokeAll?(tenantId: string, userId: string, auditEvent?: (session: AuthSession) => AuditEventInput): Promise<number>;
  cleanupExpired?(before: Date, limit: number): Promise<number>;
}

export interface AuthIdentityRepository {
  resolveIdentity(input: Pick<AuthUser, "userId" | "tenantId" | "email">): Promise<AuthUser | undefined>;
}

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: AuthRole;
}

export type ProjectPermission = "view" | "manage" | "evaluate";

export interface ProjectMembership {
  projectId: string;
  tenantId: string;
  userId: string;
  permissions: readonly ProjectPermission[];
}

export interface ProjectMembershipRepository {
  findMembership(input: { tenantId: string; projectId: string; userId: string }): Promise<ProjectMembership | undefined>;
}

export interface ProjectRoleGrantRepository {
  canGrantRole(input: { tenantId: string; projectId: string; actorUserId: string; targetUserId: string }): Promise<boolean>;
}
