import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationProfileDataSchema, applicationQuestionInputSchema, validateAnswerValue } from "./application-data.ts";

test("application questions validate options by type and reject duplicate values", () => {
  const question = { questionText: "Which role?", questionType: "single_choice", required: true, displayOrder: 0, options: [{ value: "eng", label: "Engineer" }] } as const;
  assert.equal(applicationQuestionInputSchema.safeParse(question).success, true);
  assert.equal(applicationQuestionInputSchema.safeParse({ ...question, options: [{ value: "x", label: "X" }, { value: "x", label: "Duplicate" }] }).success, false);
  assert.equal(applicationQuestionInputSchema.safeParse({ ...question, questionType: "boolean", options: question.options }).success, false);
});

test("answer validation distinguishes missing values from present empty answers", () => {
  const question = applicationQuestionInputSchema.parse({ questionText: "Why?", questionType: "short_text", required: false, displayOrder: 0 });
  assert.equal(validateAnswerValue(question, ""), true);
  assert.equal(validateAnswerValue(question, undefined), false);
  assert.equal(validateAnswerValue(question, true), false);
});

test("profile snapshots require provenance and separate claims, facts, inferences and uncertainty", () => {
  const valid = { schemaVersion: 1, extractedClaims: [{ field: "years", value: 5, evidence: [{ documentId: "11111111-1111-4111-8111-111111111111", page: 2 }] }], verifiedFacts: [], inferences: [], missingEvidence: [{ field: "degree", reason: "No document found" }], uncertainty: [] };
  assert.equal(applicationProfileDataSchema.safeParse(valid).success, true);
  assert.equal(applicationProfileDataSchema.safeParse({ ...valid, extractedClaims: [{ field: "years", value: 5, evidence: [] }] }).success, false);
});
