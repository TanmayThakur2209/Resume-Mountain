import assert from "node:assert/strict";
import { test } from "node:test";
import { approveCommunicationSchema, communicationDraftSchema } from "./communications.ts";

test("communication drafts validate application-specific email and message content", () => {
  const draft = { recipientEmail: "candidate@example.test", subject: "Interview follow-up", body: "Thank you for meeting." };
  assert.equal(communicationDraftSchema.safeParse(draft).success, true);
  assert.equal(communicationDraftSchema.safeParse({ ...draft, recipientEmail: "not-an-email" }).success, false);
  assert.equal(communicationDraftSchema.safeParse({ ...draft, subject: " " }).success, false);
  assert.equal(approveCommunicationSchema.safeParse({ approvalConfirmed: false, previewHash: "a".repeat(64), idempotencyKey: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }).success, false);
});
