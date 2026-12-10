import type { IncomingMessage } from "node:http";
import type { AuthService } from "./auth-service.ts";
import { readCookie } from "./cookie.ts";
import type { AuthorizationService } from "./authorization-service.ts";
import type { AuthSession, ProjectPermission } from "./types.ts";
import { ApiError } from "../lib/api-error.ts";

export async function requireAuthenticatedUser(
  request: IncomingMessage,
  authService: AuthService,
  cookieName?: string,
): Promise<AuthSession> {
  const token = readCookie(request, cookieName);
  const session = await authService.sessions.find(token);
  if (!session) throw new ApiError(401, "unauthenticated", "Sign in to continue.");
  return session;
}

export function requireRole(
  session: AuthSession,
  authorization: AuthorizationService,
  allowedRoles: readonly AuthSession["user"]["role"][],
): void {
  authorization.requireRole(session, allowedRoles);
}

export function requireTenantAccess(
  session: AuthSession,
  authorization: AuthorizationService,
  requestedTenantId?: string,
) {
  return authorization.requireTenantAccess(session, requestedTenantId);
}

export function requireProjectAccess(
  session: AuthSession,
  authorization: AuthorizationService,
  projectId: string,
  permission: ProjectPermission,
): Promise<void> {
  return authorization.requireProjectAccess(session, projectId, permission);
}
