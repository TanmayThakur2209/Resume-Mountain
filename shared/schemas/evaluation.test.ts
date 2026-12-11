import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluationCriterionSchema } from "./evaluation.ts";

const criterion = (name: string, description = "Backend skill.") => ({
  id: crypto.randomUUID(), name, description, weight: 10, qualification: "required" as const,
});

test("technical phrases such as race conditions and message age are accepted", () => {
  assert.equal(evaluationCriterionSchema.safeParse(criterion("Debugging race conditions in concurrent services")).success, true);
  assert.equal(evaluationCriterionSchema.safeParse(criterion("Monitoring message age in Kafka queues")).success, true);
});

test("protected attributes are still rejected and the error names the term", () => {
  for (const text of ["Candidate age under 30", "Preferred gender", "Same race as the team", "No career gaps"]) {
    assert.equal(evaluationCriterionSchema.safeParse(criterion(text)).success, false, text);
  }
  const result = evaluationCriterionSchema.safeParse(criterion("Preferred gender"));
  assert.ok(!result.success && result.error.issues[0]?.message.includes('"gender"'));
});

test("a protected term next to a technical phrase is still rejected", () => {
  assert.equal(evaluationCriterionSchema.safeParse(criterion("Handles race conditions", "Must be under a certain age.")).success, false);
});
