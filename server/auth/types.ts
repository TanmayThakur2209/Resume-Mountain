import type { AuthRole, AuthUser } from "../../shared/schemas/auth.ts";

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
  set(tokenDigest: string, session: AuthSession): Promise<void>;
  delete(tokenDigest: string): Promise<void>;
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
