import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { AUTH_COOKIE_NAME } from "../auth/cookie.ts";

const origin = "http://127.0.0.1:5173";
const sessions = new AuthSessionService(new InMemoryAuthSessionStore(), 60_000);
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "manager@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Manager", role: "manager" }), sessions);
const calls: string[] = [];
const documentProcessingService = {
  async list() { calls.push("list"); return []; },
  async reprocess() { calls.push("reprocess"); return { id: "33333333-3333-4333-8333-333333333333" }; },
  async retry() { calls.push("retry"); return { id: "33333333-3333-4333-8333-333333333333" }; },
};
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, documentProcessingService: documentProcessingService as never, expectedOrigin: origin } });
let baseUrl = "";
const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const documentId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

before(async () => { await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected API TCP address"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });

async function cookie(): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "manager@example.test", password: "test-password-1234" }) });
  assert.equal(response.status, 200);
  return (response.headers.get("set-cookie") ?? "").split(";")[0]!;
}

test("resume processing routes require a valid authenticated session", async () => {
  const response = await fetch(`${baseUrl}/api/applications/${applicationId}/processing`);
  assert.equal(response.status, 401);
  assert.deepEqual(calls, []);
});

test("processing status is routed only after authentication and state changes require same origin", async () => {
  const sessionCookie = await cookie();
  const status = await fetch(`${baseUrl}/api/applications/${applicationId}/processing`, { headers: { cookie: sessionCookie } });
  assert.equal(status.status, 200);
  assert.deepEqual((await status.json()).data, []);
  const denied = await fetch(`${baseUrl}/api/applications/${applicationId}/documents/${documentId}/process`, { method: "POST", headers: { cookie: sessionCookie, "content-type": "application/json" }, body: "{}" });
  assert.equal(denied.status, 403);
  const accepted = await fetch(`${baseUrl}/api/applications/${applicationId}/documents/${documentId}/process`, { method: "POST", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: "{}" });
  assert.equal(accepted.status, 201);
  assert.deepEqual(calls, ["list", "reprocess"]);
});

test("processing route identifier and retry body validation use the API error convention", async () => {
  const sessionCookie = await cookie();
  const badId = await fetch(`${baseUrl}/api/applications/not-a-uuid/processing`, { headers: { cookie: sessionCookie } });
  assert.equal(badId.status, 400);
  const retry = await fetch(`${baseUrl}/api/applications/${applicationId}/processing/${documentId}`, { method: "POST", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: JSON.stringify({ unexpected: true }) });
  assert.equal(retry.status, 400);
  assert.deepEqual(calls, ["list", "reprocess"]);
});
