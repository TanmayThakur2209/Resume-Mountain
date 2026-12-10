import type { IncomingMessage } from "node:http";

export const AUTH_COOKIE_NAME = "resume_mountain_session";

export function readCookie(request: IncomingMessage, cookieName = AUTH_COOKIE_NAME): string | undefined {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return undefined;
  for (const cookie of cookieHeader.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) continue;
    return cookie.slice(separator + 1).trim();
  }
  return undefined;
}

export function createSessionCookie(token: string, maxAgeSeconds: number, secure: boolean, cookieName = AUTH_COOKIE_NAME): string {
  const attributes = [
    `${cookieName}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}

export function createClearedSessionCookie(secure: boolean, cookieName = AUTH_COOKIE_NAME): string {
  const attributes = [
    `${cookieName}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}
