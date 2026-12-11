import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AUTH_COOKIE_NAME } from "../auth/cookie.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { AuthSessionService } from "../auth/session-service.ts";

const origin = "http://127.0.0.1:5173";
const sessions = new AuthSessionService(new InMemoryAuthSessionStore(), 60_000);
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "eval@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Evaluator", role: "manager" }), sessions);
const calls: string[] = [];
const batchId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const applicationId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const evaluationService = {
  async rubric() { calls.push("rubric"); return { version: null, rubric: null, updatedAt: null }; },
  async saveRubric(_session: unknown, _projectId: string, body: unknown) { calls.push("save-rubric"); return body; },
  async candidates() { calls.push("candidates"); return []; },
  async listBatches() { calls.push("list-batches"); return []; },
  async startBatch(_session: unknown, _projectId: string, body: unknown) { calls.push("start"); return { id: batchId, status: "queued", selectedCount: Array.isArray((body as { applicationIds?: unknown[] }).applicationIds) ? (body as { applicationIds: unknown[] }).applicationIds.length : 0, reused: false }; },
  async batch() { calls.push("batch"); return { id: batchId, status: "queued" }; },
  async retryBatch() { calls.push("retry"); return { id: batchId, status: "queued", retryCount: 1 }; },
  async applicationHistory() { calls.push("history"); return []; },
};
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, evaluationService: evaluationService as never, expectedOrigin: origin } });
let baseUrl = "";

before(async () => { await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected API TCP address"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });

async function cookie(): Promise<string> {
  const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "eval@example.test", password: "test-password-1234" }) });
  assert.equal(response.status, 200);
  const value = response.headers.get("set-cookie") ?? "";
  assert.ok(value.startsWith(`${AUTH_COOKIE_NAME}=`));
  return value.split(";")[0]!;
}

test("evaluation endpoints require authentication and same-origin for rubric writes and starts", async () => {
  const denied = await fetch(`${baseUrl}/api/projects/${projectId}/evaluation-rubric`);
  assert.equal(denied.status, 401);
  const sessionCookie = await cookie();
  const noOrigin = await fetch(`${baseUrl}/api/projects/${projectId}/evaluation-rubric`, { method: "PUT", headers: { cookie: sessionCookie, "content-type": "application/json" }, body: "{}" });
  assert.equal(noOrigin.status, 403);
  const accepted = await fetch(`${baseUrl}/api/projects/${projectId}/evaluation-rubric`, { method: "PUT", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: JSON.stringify({ criteria: [{ id: applicationId, name: "Role skills", description: "Evidence of role-specific skills", weight: 100, qualification: "required" }], instructions: "" }) });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).data.criteria[0].weight, 100);
  assert.deepEqual(calls, ["save-rubric"]);
});

test("evaluation batch routes validate IDs and only start through explicit same-origin POST", async () => {
  const sessionCookie = await cookie();
  const invalid = await fetch(`${baseUrl}/api/projects/${projectId}/evaluation-batches`, { method: "POST", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: JSON.stringify({ applicationIds: [applicationId, applicationId], idempotencyKey: batchId }) });
  assert.equal(invalid.status, 400);
  const started = await fetch(`${baseUrl}/api/projects/${projectId}/evaluation-batches`, { method: "POST", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: JSON.stringify({ applicationIds: [applicationId], idempotencyKey: batchId }) });
  assert.equal(started.status, 201);
  const history = await fetch(`${baseUrl}/api/applications/${applicationId}/evaluations`, { headers: { cookie: sessionCookie } });
  assert.equal(history.status, 200);
  const detail = await fetch(`${baseUrl}/api/evaluation-batches/${batchId}`, { headers: { cookie: sessionCookie } });
  assert.equal(detail.status, 200);
  const retry = await fetch(`${baseUrl}/api/evaluation-batches/${batchId}/retry`, { method: "POST", headers: { cookie: sessionCookie, origin, "content-type": "application/json" }, body: "{}" });
  assert.equal(retry.status, 200);
  assert.deepEqual(calls, ["save-rubric", "start", "history", "batch", "retry"]);
});
