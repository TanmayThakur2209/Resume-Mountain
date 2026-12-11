import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";

const origin = "http://127.0.0.1:5173"; const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; const appId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; const communicationId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; const calls: string[] = [];
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "comms@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Communications Manager", role: "manager" }), new AuthSessionService(new InMemoryAuthSessionStore(), 60_000));
const communicationService = { async listProject(_session: unknown, id: string) { calls.push(`project:${id}`); return []; }, async listApplication(_session: unknown, id: string) { calls.push(`application:${id}`); return []; }, async createDraft(_session: unknown, id: string) { calls.push(`draft:${id}`); return { id: communicationId }; }, async updateDraft(_session: unknown, id: string) { calls.push(`update:${id}`); return { id }; }, async preview(_session: unknown, id: string) { calls.push(`preview:${id}`); return { communication: { id }, previewHash: "a".repeat(64) }; }, async approveAndSend(_session: unknown, id: string) { calls.push(`approve-send:${id}`); return { communication: { id, status: "simulated" }, replayed: false }; } };
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, communicationService: communicationService as never, expectedOrigin: origin } }); let baseUrl = "";
before(async () => { await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected listener"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
async function cookie() { const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "comms@example.test", password: "test-password-1234" }) }); assert.equal(response.status, 200); return (response.headers.get("set-cookie") ?? "").split(";")[0]!; }

test("communications routes require authentication and same-origin for draft changes and approval", async () => {
  assert.equal((await fetch(`${baseUrl}/api/communications?projectId=${projectId}`)).status, 401); const session = await cookie();
  assert.equal((await fetch(`${baseUrl}/api/communications?projectId=${projectId}`, { headers: { cookie: session } })).status, 200);
  const body = JSON.stringify({ recipientEmail: "candidate@example.test", subject: "Next steps", body: "Please review the interview details." });
  assert.equal((await fetch(`${baseUrl}/api/applications/${appId}/communications`, { method: "POST", headers: { cookie: session, "content-type": "application/json" }, body })).status, 403);
  const headers = { cookie: session, origin, "content-type": "application/json" };
  assert.equal((await fetch(`${baseUrl}/api/applications/${appId}/communications`, { method: "POST", headers, body })).status, 201);
  assert.equal((await fetch(`${baseUrl}/api/applications/${appId}/communications`, { headers: { cookie: session } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/communications/${communicationId}`, { method: "PUT", headers, body })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/communications/${communicationId}/preview`, { headers: { cookie: session } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/communications/${communicationId}/approve-send`, { method: "POST", headers, body: JSON.stringify({ approvalConfirmed: true, previewHash: "a".repeat(64), idempotencyKey: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }) })).status, 200);
  assert.deepEqual(calls, [`project:${projectId}`, `draft:${appId}`, `application:${appId}`, `update:${communicationId}`, `preview:${communicationId}`, `approve-send:${communicationId}`]);
});
