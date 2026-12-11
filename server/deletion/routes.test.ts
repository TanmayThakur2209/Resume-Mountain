import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";

const origin = "http://127.0.0.1:5173";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const calls: string[] = [];
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "delete@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Deletion Manager", role: "manager" }), new AuthSessionService(new InMemoryAuthSessionStore(), 60_000));
const projectService = { async delete(_session: unknown, id: string) { calls.push(`project:${id}`); return { id, deleted: true, alreadyDeleted: calls.filter(value => value === `project:${id}`).length > 1 }; } };
const applicationService = { async delete(_session: unknown, id: string) { calls.push(`application:${id}`); return { id, deleted: true, alreadyDeleted: calls.filter(value => value === `application:${id}`).length > 1 }; } };
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: projectService as never, applicationService: applicationService as never, expectedOrigin: origin } });
let baseUrl = "";
before(async () => { await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected API listener"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
async function cookie() { const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "delete@example.test", password: "test-password-1234" }) }); assert.equal(response.status, 200); return (response.headers.get("set-cookie") ?? "").split(";")[0]!; }

test("deletion routes require authentication and same-origin, then dispatch application/project deletes", async () => {
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}`, { method: "DELETE", headers: { origin } })).status, 401);
  const session = await cookie();
  assert.equal((await fetch(`${baseUrl}/api/applications/${applicationId}`, { method: "DELETE", headers: { cookie: session } })).status, 403);
  const headers = { cookie: session, origin };
  assert.equal((await fetch(`${baseUrl}/api/applications/${applicationId}`, { method: "DELETE", headers })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/applications/${applicationId}`, { method: "DELETE", headers })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}`, { method: "DELETE", headers })).status, 200);
  assert.deepEqual(calls, [`application:${applicationId}`, `application:${applicationId}`, `project:${projectId}`]);
});
