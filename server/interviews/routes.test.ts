import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "../app.ts";
import { AuthService } from "../auth/auth-service.ts";
import { AuthSessionService } from "../auth/session-service.ts";
import { InMemoryAuthSessionStore } from "../auth/session-store.ts";
import { LocalDevelopmentAuthProvider } from "../auth/local-auth-provider.ts";

const origin = "http://127.0.0.1:5173"; const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; const appId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; const interviewId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const calls: string[] = [];
const authService = new AuthService(new LocalDevelopmentAuthProvider({ email: "interview@example.test", password: "test-password-1234", userId: "11111111-1111-4111-8111-111111111111", tenantId: "22222222-2222-4222-8222-222222222222", displayName: "Interview Manager", role: "manager" }), new AuthSessionService(new InMemoryAuthSessionStore(), 60_000));
const interviewService = { async listProject(_s: unknown, id: string) { calls.push(`project:${id}`); return []; }, async listApplication(_s: unknown, id: string) { calls.push(`app:${id}`); return []; }, async schedule(_s: unknown, id: string, body: unknown) { calls.push(`schedule:${id}:${(body as {applicationId:string}).applicationId}`); return { id: interviewId }; }, async updateSchedule(_s: unknown, id: string) { calls.push(`update:${id}`); return { id }; }, async complete(_s: unknown, id: string) { calls.push(`complete:${id}`); return { id }; }, async cancel(_s: unknown, id: string) { calls.push(`cancel:${id}`); return { id }; }, async saveFeedback(_s: unknown, id: string) { calls.push(`feedback:${id}`); return { id }; }, async feedbackHistory(_s: unknown, id: string) { calls.push(`history:${id}`); return []; } };
const server = createApiServer({ environment: "test", authService, expectedOrigin: origin, recruitment: { authService, projectService: {} as never, applicationService: {} as never, interviewService: interviewService as never, expectedOrigin: origin } }); let baseUrl = "";
before(async () => { await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("Expected listener"); baseUrl = `http://127.0.0.1:${address.port}`; });
after(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
async function cookie() { const response = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email: "interview@example.test", password: "test-password-1234" }) }); assert.equal(response.status, 200); return (response.headers.get("set-cookie") ?? "").split(";")[0]!; }

test("interview routes authenticate and protect every mutation with same-origin validation", async () => {
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}/interviews`)).status, 401); const session = await cookie();
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}/interviews`, { headers: { cookie: session } })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}/interviews`, { method: "POST", headers: { cookie: session, "content-type": "application/json" }, body: JSON.stringify({ applicationId: appId }) })).status, 403);
  const headers = { cookie: session, origin, "content-type": "application/json" }; const schedule = { applicationId: appId, interviewType: "video", scheduledAt: "2027-01-01T10:00:00.000Z", location: null, meetingLink: "https://meet.example.test/room", interviewerName: "Manager", interviewerEmail: null, instructions: null };
  assert.equal((await fetch(`${baseUrl}/api/projects/${projectId}/interviews`, { method: "POST", headers, body: JSON.stringify(schedule) })).status, 201);
  for (const [url, method, body] of [[`${baseUrl}/api/interviews/${interviewId}`, "PUT", schedule], [`${baseUrl}/api/interviews/${interviewId}/complete`, "POST", {}], [`${baseUrl}/api/interviews/${interviewId}/cancel`, "POST", {}], [`${baseUrl}/api/interviews/${interviewId}/feedback`, "PUT", { ratings: [], overallNotes: null }]] as const) assert.ok([200, 201].includes((await fetch(url, { method, headers, body: JSON.stringify(body) })).status));
  await fetch(`${baseUrl}/api/interviews/${interviewId}/feedback-history`, { headers: { cookie: session } }); await fetch(`${baseUrl}/api/applications/${appId}/interviews`, { headers: { cookie: session } });
  assert.deepEqual(calls, [`project:${projectId}`, `schedule:${projectId}:${appId}`, `update:${interviewId}`, `complete:${interviewId}`, `cancel:${interviewId}`, `feedback:${interviewId}`, `history:${interviewId}`, `app:${appId}`]);
});
