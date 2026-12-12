import assert from "node:assert/strict";
import { test } from "node:test";
import {
  findMissingRequiredMultipleChoiceQuestion,
  type PublicApplicationQuestion,
} from "./public-question-validation.ts";

const requiredChoice: PublicApplicationQuestion = {
  id: "work-mode",
  questionText: "Which work modes suit you?",
  questionType: "multiple_choice",
  required: true,
};

test("finds a required multiple-choice question with no answer", () => {
  assert.equal(findMissingRequiredMultipleChoiceQuestion([requiredChoice], {}), requiredChoice);
});

test("finds a required multiple-choice question with an empty selection", () => {
  assert.equal(findMissingRequiredMultipleChoiceQuestion([requiredChoice], { "work-mode": [] }), requiredChoice);
});

test("accepts a required multiple-choice question with one or more selected values", () => {
  assert.equal(
    findMissingRequiredMultipleChoiceQuestion([requiredChoice], { "work-mode": ["remote"] }),
    undefined,
  );
  assert.equal(
    findMissingRequiredMultipleChoiceQuestion([requiredChoice], { "work-mode": ["remote", "hybrid"] }),
    undefined,
  );
});

test("does not require optional or non-multiple-choice questions in this check", () => {
  const optionalChoice = { ...requiredChoice, required: false };
  const requiredText = { ...requiredChoice, id: "experience", questionType: "short_text" };

  assert.equal(findMissingRequiredMultipleChoiceQuestion([optionalChoice], {}), undefined);
  assert.equal(findMissingRequiredMultipleChoiceQuestion([requiredText], {}), undefined);
});

test("returns the first unanswered required multiple-choice question", () => {
  const secondChoice = { ...requiredChoice, id: "availability", questionText: "When can you start?" };

  assert.equal(
    findMissingRequiredMultipleChoiceQuestion([requiredChoice, secondChoice], { "work-mode": ["remote"] }),
    secondChoice,
  );
});
