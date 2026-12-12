import assert from "node:assert/strict";
import { test } from "node:test";
import { allText, hasRejectionLanguage, parse } from "./harness.ts";

const base = { findings: [], strengths: [], missingQualifications: [], uncertainties: [], overallAssessment: "A solid match on the stated criteria." };

test("rejection language is detected anywhere candidate-facing, not only in the overall assessment", () => {
  assert.equal(hasRejectionLanguage(base), false);
  assert.equal(hasRejectionLanguage({ ...base, overallAssessment: "This candidate should be rejected." }), true);
  assert.equal(hasRejectionLanguage({ ...base, findings: [{ criterionId: "c", evidenceStatus: "supports", explanation: "Unsuitable for the role.", evidenceIds: [] }] }), true);
  assert.equal(hasRejectionLanguage({ ...base, uncertainties: [{ detail: "Do not hire until this is clarified.", evidenceIds: [] }] }), true);
  assert.equal(hasRejectionLanguage({ ...base, strengths: [{ text: "Not a fit despite strong Go.", evidenceIds: [] }] }), true);
  assert.equal(hasRejectionLanguage({ ...base, missingQualifications: [{ criterionId: "c", explanation: "Disqualified by this gap.", evidenceIds: [] }] }), true);
  assert.match(allText({ ...base, uncertainties: [{ detail: "check original", evidenceIds: [] }] }), /check original/);
});

test("parse applies the backend consistency rule and tolerates missing or broken replies", () => {
  const reply = JSON.stringify({
    ...base,
    findings: [
      { criterionId: "java", evidenceStatus: "uncertain", explanation: "Kotlin found.", evidenceIds: ["ev-1"] },
      { criterionId: "go", evidenceStatus: "not_found", explanation: "Not stated.", evidenceIds: [] },
    ],
    missingQualifications: [
      { criterionId: "java", explanation: "No Java.", evidenceIds: [] },
      { criterionId: "go", explanation: "No Go.", evidenceIds: [] },
    ],
  });
  const out = parse(`Here you go: ${reply}`);
  assert.deepEqual(out.missingQualifications.map((m: any) => m.criterionId), ["go"]);
  assert.equal(parse(undefined), undefined);
  assert.equal(parse("not json"), undefined);
});
