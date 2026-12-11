import assert from "node:assert/strict";
import test from "node:test";
import { advisoryFlags } from "../services/fairness-audit.ts";

test("criterion concerns are advisory, explicit and never rewrite supplied criteria", () => {
  const input = { criteria: [{ id: "c1", name: "Culture fit", description: "Fit with team norms" }, { id: "c2", name: "Role communication", description: "Clear written status updates" }] };
  const original = structuredClone(input);
  const flags = advisoryFlags(input);
  assert.equal(flags.length, 1);
  assert.equal(flags[0]?.criterionId, "c1");
  assert.equal(flags[0]?.advisory, true);
  assert.deepEqual(input, original);
});
