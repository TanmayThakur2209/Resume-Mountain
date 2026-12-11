import { z } from "zod";

export const questionOptionSchema = z.object({ value: z.string().trim().min(1).max(100), label: z.string().trim().min(1).max(200) }).strict();
const questionBase = z.object({ questionText: z.string().trim().min(1).max(10_000), required: z.boolean(), displayOrder: z.number().int().min(0) });
export const applicationQuestionInputSchema = z.discriminatedUnion("questionType", [
  questionBase.extend({ questionType: z.literal("short_text"), options: z.null().optional() }),
  questionBase.extend({ questionType: z.literal("long_text"), options: z.null().optional() }),
  questionBase.extend({ questionType: z.literal("boolean"), options: z.null().optional() }),
  questionBase.extend({ questionType: z.literal("single_choice"), options: z.array(questionOptionSchema).min(1).max(100) }).superRefine(uniqueOptions),
  questionBase.extend({ questionType: z.literal("multiple_choice"), options: z.array(questionOptionSchema).min(1).max(100) }).superRefine(uniqueOptions),
]);

function uniqueOptions(value: { options: Array<{ value: string; label: string }> }, context: z.RefinementCtx): void {
  if (new Set(value.options.map((option) => option.value)).size !== value.options.length) {
    context.addIssue({ code: "custom", path: ["options"], message: "Option values must be unique." });
  }
}

export const profileEvidenceSchema = z.object({
  documentId: z.string().uuid().optional(),
  answerId: z.string().uuid().optional(),
  page: z.number().int().positive().optional(),
  section: z.string().max(300).optional(),
  span: z.object({ start: z.number().int().nonnegative(), end: z.number().int().positive() }).optional(),
}).strict().superRefine((evidence, context) => {
  if (Number(Boolean(evidence.documentId)) + Number(Boolean(evidence.answerId)) !== 1) {
    context.addIssue({ code: "custom", message: "Evidence must reference exactly one document or answer." });
  }
  if (evidence.span && evidence.span.end <= evidence.span.start) {
    context.addIssue({ code: "custom", path: ["span"], message: "Evidence span end must be after its start." });
  }
});

const profileClaimSchema = z.object({ field: z.string().min(1).max(200), value: z.unknown(), evidence: z.array(profileEvidenceSchema).min(1) }).strict();
export const applicationProfileDataSchema = z.object({
  schemaVersion: z.literal(1),
  extractedClaims: z.array(profileClaimSchema),
  verifiedFacts: z.array(profileClaimSchema),
  inferences: z.array(profileClaimSchema),
  missingEvidence: z.array(z.object({ field: z.string().min(1).max(200), reason: z.string().min(1).max(2000) }).strict()),
  uncertainty: z.array(z.object({ field: z.string().min(1).max(200), detail: z.string().min(1).max(2000), evidence: z.array(profileEvidenceSchema) }).strict()),
}).strict();

export type ApplicationQuestionInput = z.infer<typeof applicationQuestionInputSchema>;
export type ApplicationProfileData = z.infer<typeof applicationProfileDataSchema>;

export function validateAnswerValue(question: ApplicationQuestionInput, answer: unknown): boolean {
  switch (question.questionType) {
    case "short_text": return typeof answer === "string" && answer.length <= 2_000;
    case "long_text": return typeof answer === "string" && answer.length <= 50_000;
    case "boolean": return typeof answer === "boolean";
    case "single_choice": return typeof answer === "string" && question.options.some((option) => option.value === answer);
    case "multiple_choice": return Array.isArray(answer) && answer.every((choice) => typeof choice === "string" && question.options.some((option) => option.value === choice)) && new Set(answer).size === answer.length;
  }
}
