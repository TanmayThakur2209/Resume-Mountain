import assert from "node:assert/strict";
import { test } from "node:test";
import { auditEventInputSchema, auditQuerySchema } from "./audit.ts";

const sessionId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const tenantId = "33333333-3333-4333-8333-333333333333";

test("audit event metadata is allow-listed and actor/resource scope is explicit", () => {
  const event = { eventType: "auth.login_succeeded", organizationId: tenantId, actorType: "user", actorUserId: userId, resourceType: "auth_session", resourceId: sessionId, metadata: { provider: "local-development" } };
  assert.equal(auditEventInputSchema.safeParse(event).success, true);
  assert.equal(auditEventInputSchema.safeParse({ ...event, metadata: { provider: "local-development", token: "secret" } }).success, false);
  assert.equal(auditEventInputSchema.safeParse({ ...event, actorUserId: null }).success, false);
});

test("audit query bounds page size and validates date ranges without accepting tenant input", () => {
  assert.deepEqual(auditQuerySchema.parse({ page: 1, pageSize: 100 }), { page: 1, pageSize: 100 });
  assert.equal(auditQuerySchema.safeParse({ pageSize: 101 }).success, false);
  assert.equal(auditQuerySchema.safeParse({ organizationId: tenantId }).success, false);
  assert.equal(auditQuerySchema.safeParse({ occurredFrom: "2026-12-12T00:00:00Z", occurredTo: "2026-12-11T00:00:00Z" }).success, false);
});
