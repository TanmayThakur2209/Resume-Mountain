import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AUTH_COOKIE_NAME } from "../auth/cookie.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { AuthSessionService } from "../auth/session-service.ts";

const origin = "http://127.0.0.1:5173";
const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const calls: string[] = [];
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "shortlist@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Shortlist Manager", role: "manager" }), new AuthSessionService(new InMemoryAuthSessionStore(), 60_000));
const shortlistService = {
  async list(_session: unknown, requestedProjectId: string) { calls.push(`list:${requestedProjectId}`); return []; },
  async status() { calls.push("status"); return { shortlisted: false, addedAt: null, membershipId: null }; },
  async add() { calls.push("add"); return { shortlisted: true, changed: calls.filter((call) => call === "add").length === 1, membershipId: applicationId }; },
  async remove() { calls.push("remove"); return { shortlisted: false, changed: calls.filter((call) => call === "remove").length === 1, membershipId: applicationId }; },
};
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, shortlistService: shortlistService as never, expectedOrigin: origin } });
let baseUrl = "";

before(async () => { await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected API TCP address"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });

async function cookie(): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "shortlist@example.test", password: "test-password-1234" }) });
  assert.equal(response.status, 200);
  return (response.headers.get("set-cookie") ?? "").split(";")[0]!;
}

test("shortlist routes require authentication, project filter, and same-origin add/remove actions", async () => {
  assert.equal((await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`)).status, 401);
  const sessionCookie = await cookie();
  assert.equal((await fetch(`${baseUrl}/api/shortlist`, { headers: { cookie: sessionCookie } })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`, { method: "PUT", headers: { cookie: sessionCookie } })).status, 403);

  const listed = await fetch(`${baseUrl}/api/shortlist?projectId=${projectId}`, { headers: { cookie: sessionCookie } });
  assert.equal(listed.status, 200);
  const state = await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`, { headers: { cookie: sessionCookie } });
  assert.equal(state.status, 200);
  const added = await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`, { method: "PUT", headers: { cookie: sessionCookie, origin } });
  assert.equal(added.status, 200);
  const repeatedAdd = await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`, { method: "PUT", headers: { cookie: sessionCookie, origin } });
  assert.equal(repeatedAdd.status, 200);
  const removed = await fetch(`${baseUrl}/api/applications/${applicationId}/shortlist`, { method: "DELETE", headers: { cookie: sessionCookie, origin } });
  assert.equal(removed.status, 200);
  assert.deepEqual(calls, [`list:${projectId}`, "status", "add", "add", "remove"]);
});
