import type { IncomingMessage, ServerResponse } from "node:http";
import { loginRequestSchema } from "../../shared/schemas/auth.ts";
import { ApiError } from "../lib/api-error.ts";
import { validateRequest } from "../lib/request-validation.ts";
import { requireSameOriginRequest } from "../middleware/csrf.ts";
import type { AuthService } from "../auth/auth-service.ts";
import { requireAuthenticatedUser } from "../auth/middleware.ts";
import {
  AUTH_COOKIE_NAME,
  createClearedSessionCookie,
  createSessionCookie,
  readCookie,
} from "../auth/cookie.ts";

const MAX_LOGIN_BODY_BYTES = 8 * 1024;

export interface AuthRouteOptions {
  authService?: AuthService;
  expectedOrigin?: string;
  cookieName?: string;
  secureCookies?: boolean;
  sessionTtlSeconds?: number;
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send request data as JSON.");
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buffer.length;
    if (totalBytes > MAX_LOGIN_BODY_BYTES) throw new ApiError(413, "request_too_large", "The request body is too large.");
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiError(400, "invalid_json", "The request body must contain valid JSON.");
  }
}

function sendJson(response: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(payload));
}

export async function handleAuthRoute(
  request: IncomingMessage,
  response: ServerResponse,
  options: AuthRouteOptions,
): Promise<boolean> {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  const authPath = path === "/api/auth/me" || path === "/api/auth/login" || path === "/api/auth/logout";
  if (!authPath) return false;
  if (!options.authService) throw new ApiError(503, "auth_unavailable", "Authentication is not configured on this server.");

  if (path === "/api/auth/me" && request.method === "GET") {
    const session = await requireAuthenticatedUser(request, options.authService, options.cookieName ?? AUTH_COOKIE_NAME);
    const identity = { ...session.user, sessionId: session.sessionId };
    sendJson(response, 200, { ok: true, data: identity });
    return true;
  }

  if (path === "/api/auth/login" && request.method === "POST") {
    requireSameOriginRequest(request, options.expectedOrigin);
    const body = validateRequest(loginRequestSchema, await readJsonBody(request));
    const created = await options.authService.login(body);
    if (!created) throw new ApiError(401, "invalid_credentials", "Email or password is incorrect.");
    const { token, session } = created;
    const identity = { ...session.user, sessionId: session.sessionId };
    sendJson(response, 200, { ok: true, data: identity }, {
      "set-cookie": createSessionCookie(
        token,
        options.sessionTtlSeconds ?? 28_800,
        options.secureCookies ?? false,
        options.cookieName ?? AUTH_COOKIE_NAME,
      ),
    });
    return true;
  }

  if (path === "/api/auth/logout" && request.method === "POST") {
    requireSameOriginRequest(request, options.expectedOrigin);
    await options.authService.logout(readCookie(request, options.cookieName ?? AUTH_COOKIE_NAME));
    sendJson(response, 200, { ok: true, data: { loggedOut: true } }, {
      "set-cookie": createClearedSessionCookie(
        options.secureCookies ?? false,
        options.cookieName ?? AUTH_COOKIE_NAME,
      ),
    });
    return true;
  }

  throw new ApiError(405, "method_not_allowed", "This HTTP method is not supported for the requested authentication route.");
}
