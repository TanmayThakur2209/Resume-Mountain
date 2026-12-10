import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "./auth-service.ts";
import { AUTH_COOKIE_NAME, createSessionCookie } from "./cookie.ts";
import { LocalDevelopmentAuthProvider } from "./local-auth-provider.ts";
import { AuthSessionService } from "./session-service.ts";
import { InMemoryAuthSessionStore } from "./session-store.ts";

const origin = "http://127.0.0.1:5173";
const sessionStore = new InMemoryAuthSessionStore();
const sessionService = new AuthSessionService(sessionStore, 60 * 60 * 1000);
const authService = new AuthService(new LocalDevelopmentAuthProvider({
  email: "manager@example.test",
  password: "local-password-1234",
  userId: "user-local-1",
  tenantId: "tenant-local-1",
  displayName: "Local Manager",
  role: "manager",
}), sessionService);
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, sessionTtlSeconds: 3600 });
let baseUrl = "";

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function login(email = "manager@example.test", password = "local-password-1234") {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

test("local login sets an HTTP-only cookie and returns identity without the session token", async () => {
  const response = await login("MANAGER@example.test");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual({ userId: body.data.userId, tenantId: body.data.tenantId, email: body.data.email, displayName: body.data.displayName, role: body.data.role }, {
    userId: "user-local-1", tenantId: "tenant-local-1", email: "manager@example.test", displayName: "Local Manager", role: "manager",
  });
  assert.equal(typeof body.data.sessionId, "string");

  const setCookie = response.headers.get("set-cookie") ?? "";
  assert.match(setCookie, new RegExp(`^${AUTH_COOKIE_NAME}=[A-Za-z0-9_-]{40,60}`));
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Path=\//i);
  assert.match(setCookie, /Max-Age=3600/i);
  assert.doesNotMatch(setCookie, /Secure/i, "local HTTP development does not set Secure");
  assert.equal(JSON.stringify(body).includes(setCookie.split(";")[0].split("=")[1]), false, "raw session token is not in the response body");
});

test("invalid credentials and missing credentials are rejected", async () => {
  const invalid = await login("manager@example.test", "wrong-local-password");
  assert.equal(invalid.status, 401);
  assert.deepEqual(await invalid.json(), { ok: false, error: { code: "invalid_credentials", message: "Email or password is incorrect." } });

  const missing = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "manager@example.test" }),
  });
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error.code, "invalid_request");

  const forgedIdentity = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: "manager@example.test", password: "local-password-1234", tenantId: "attacker-tenant", role: "owner" }),
  });
  assert.equal(forgedIdentity.status, 400, "login accepts credentials only, not browser-provided authorization claims");
});

test("/api/auth/me retrieves the user from the server-side session", async () => {
  const loginResponse = await login();
  const cookie = (loginResponse.headers.get("set-cookie") ?? "").split(";")[0];
  const response = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie } });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.userId, "user-local-1");
});

test("/api/auth/me rejects requests without a valid session", async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "unauthenticated");

  const invalid = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: `${AUTH_COOKIE_NAME}=not-a-session` } });
  assert.equal(invalid.status, 401);
});

test("logout revokes the session, clears its cookie, and is idempotent", async () => {
  const loginResponse = await login();
  const cookie = (loginResponse.headers.get("set-cookie") ?? "").split(";")[0];
  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { origin, cookie } });
  assert.equal(logout.status, 200);
  assert.deepEqual(await logout.json(), { ok: true, data: { loggedOut: true } });
  const clearedCookie = logout.headers.get("set-cookie") ?? "";
  assert.match(clearedCookie, /HttpOnly/i);
  assert.match(clearedCookie, /SameSite=Lax/i);
  assert.match(clearedCookie, /Max-Age=0/i);
  assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie } })).status, 401);

  const repeatedLogout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { origin } });
  assert.equal(repeatedLogout.status, 200);
});

test("state-changing requests require the configured same origin", async () => {
  const noOrigin = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST" });
  assert.equal(noOrigin.status, 403);
  const crossOrigin = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: { origin: "https://attacker.example" } });
  assert.equal(crossOrigin.status, 403);
  assert.equal((await crossOrigin.json()).error.code, "origin_not_allowed");
});

test("session tokens expire and malformed tokens cannot retrieve sessions", async () => {
  const store = new InMemoryAuthSessionStore();
  let now = 1_000;
  const sessions = new AuthSessionService(store, 500, () => now);
  const { token, session } = await sessions.create({
    userId: "u1", tenantId: "t1", email: "m@example.test", displayName: "Manager", role: "manager",
  });
  assert.equal((await sessions.find(token))?.sessionId, session.sessionId);
  assert.equal(await sessions.find("invalid"), undefined);
  now = 1_501;
  assert.equal(await sessions.find(token), undefined);
});

test("cookie helper adds Secure only when the server is configured for HTTPS", () => {
  assert.match(createSessionCookie("random-token-value", 600, true), /; Secure$/);
  assert.doesNotMatch(createSessionCookie("random-token-value", 600, false), /Secure/);
});
