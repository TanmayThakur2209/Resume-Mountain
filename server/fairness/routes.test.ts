import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";

const origin = "http://127.0.0.1:5173";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const calls: string[] = [];
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "fairness@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Fairness Manager", role: "manager" }), new AuthSessionService(new InMemoryAuthSessionStore(), 60_000));
const fairnessAuditService = {
  async summary(_session: unknown, id: string) { calls.push(`summary:${id}`); return { evaluationActivity: {}, evidenceCoverage: {} }; },
  async audit(_session: unknown, id: string, query: unknown) { calls.push(`audit:${id}:${JSON.stringify(query)}`); return { events: [], total: 0, page: 1, pageSize: 50 }; },
  async exportAudit(_session: unknown, id: string, query: unknown) { calls.push(`export:${id}:${JSON.stringify(query)}`); return '"event_type"\r\n"project.created"'; },
};
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, fairnessAuditService: fairnessAuditService as never, expectedOrigin: origin } });
let baseUrl = "";
before(async () => { await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected listener"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
async function cookie() { const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "fairness@example.test", password: "test-password-1234" }) }); assert.equal(response.status, 200); return (response.headers.get("set-cookie") ?? "").split(";")[0]!; }

test("fairness and audit endpoints require authentication and pass project filters to scoped services", async () => {
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}/fairness`)).status, 401);
  const session = await cookie();
  const summary = await fetch(`${baseUrl}/api/projects/${projectId}/fairness`, { headers: { cookie: session } });
  assert.equal(summary.status, 200);
  assert.equal(calls.at(-1), `summary:${projectId}`);
  const audit = await fetch(`${baseUrl}/api/projects/${projectId}/audit?eventType=project.created&page=2&query=project`, { headers: { cookie: session } });
  assert.equal(audit.status, 200);
  assert.match(calls.at(-1) ?? "", /"page":2.*"eventType":"project.created"/);
  const exported = await fetch(`${baseUrl}/api/projects/${projectId}/audit/export?eventType=project.created`, { headers: { cookie: session } });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get("content-type") ?? "", /text\/csv/);
  assert.match(exported.headers.get("content-disposition") ?? "", /attachment/);
  assert.match(await exported.text(), /project\.created/);
  assert.match(calls.at(-1) ?? "", /^export:/);
});
