import { z } from "zod";
import { storedEvidenceSchema } from "./resume-profile.ts";

const prohibited = /\b(age|date of birth|gender|sex|race|ethnicity|religion|disability|marital status|pregnan\w*|nationality|citizenship|sexual orientation|caste|veteran status|college prestige|university prestige|institution prestige|school ranking|career gaps?|employment gaps?|culture fit|native speaker|zip code|postcode)\b/i;

// Technical idioms that contain a protected-looking word but are job-related for engineering roles.
const technicalPhrases = /\b(race conditions?|data races?|(?:message|data|cache|record|log|token|queue|item|event) age|age of (?:messages?|data|records?|events?))\b/gi;

export const evaluationCriterionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2_000),
  weight: z.number().int().min(1).max(100),
  qualification: z.enum(["required", "preferred"]),
}).strict().superRefine((criterion, ctx) => {
  const matched = `${criterion.name} ${criterion.description}`.replace(technicalPhrases, " ").match(prohibited);
  if (matched) ctx.addIssue({ code: "custom", message: `Evaluation criteria must be job-related and cannot use protected attributes, prestige, or career gaps (found "${matched[0]}"). Rephrase the criterion.` });
});

export const evaluationRubricSchema = z.object({
  criteria: z.array(evaluationCriterionSchema).min(1).max(40),
  instructions: z.string().trim().max(8_000).default(""),
}).strict().superRefine((rubric, ctx) => {
  if (new Set(rubric.criteria.map((criterion) => criterion.id)).size !== rubric.criteria.length) ctx.addIssue({ code: "custom", path: ["criteria"], message: "Criterion IDs must be unique." });
  const total = rubric.criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
  if (total !== 100) ctx.addIssue({ code: "custom", path: ["criteria"], message: "Criterion weights must total 100." });
});

export const saveEvaluationRubricSchema = evaluationRubricSchema;

export const startEvaluationBatchSchema = z.object({
  applicationIds: z.array(z.string().uuid()).min(1).max(100),
  idempotencyKey: z.string().uuid(),
}).strict().superRefine((input, ctx) => {
  if (new Set(input.applicationIds).size !== input.applicationIds.length) ctx.addIssue({ code: "custom", path: ["applicationIds"], message: "An application can only appear once in a batch." });
});

export const retryEvaluationBatchSchema = z.object({}).strict();

export const evaluationAnswerSnapshotSchema = z.object({
  answerId: z.string().uuid(),
  questionId: z.string().uuid(),
  questionText: z.string().max(10_000),
  questionType: z.enum(["short_text", "long_text", "single_choice", "multiple_choice", "boolean"]),
  answerValue: z.union([z.string(), z.array(z.string()), z.boolean()]),
}).strict();
export type EvaluationAnswerSnapshot = z.infer<typeof evaluationAnswerSnapshotSchema>;

export const evaluationEvidenceReferenceSchema = z.object({
  id: z.string().min(1).max(240),
  evidence: storedEvidenceSchema,
}).strict();

export const evaluationFindingSchema = z.object({
  criterionId: z.string().uuid(),
  evidenceStatus: z.enum(["supports", "partially_supports", "contradicts", "not_found", "uncertain"]),
  explanation: z.string().trim().min(1).max(2_000),
  evidenceIds: z.array(z.string().min(1).max(240)).max(12),
}).strict().superRefine((finding, ctx) => {
  if (["supports", "partially_supports", "contradicts"].includes(finding.evidenceStatus) && finding.evidenceIds.length === 0) ctx.addIssue({ code: "custom", path: ["evidenceIds"], message: "A supported or contradicted finding must cite evidence." });
});

export const evaluationModelOutputSchema = z.object({
  findings: z.array(evaluationFindingSchema).max(40),
  strengths: z.array(z.object({ text: z.string().trim().min(1).max(1_000), evidenceIds: z.array(z.string().min(1).max(240)).min(1).max(12) }).strict()).max(30),
  missingQualifications: z.array(z.object({ criterionId: z.string().uuid(), explanation: z.string().trim().min(1).max(1_000), evidenceIds: z.array(z.string().min(1).max(240)).max(12) }).strict()).max(40),
  uncertainties: z.array(z.object({ detail: z.string().trim().min(1).max(1_000), evidenceIds: z.array(z.string().min(1).max(240)).max(12) }).strict()).max(30),
  overallAssessment: z.string().trim().min(1).max(3_000),
}).strict();

export const evaluationResultSchema = z.object({
  findings: z.array(z.object({
    criterionId: z.string().uuid(),
    evidenceStatus: z.enum(["supports", "partially_supports", "contradicts", "not_found", "uncertain"]),
    explanation: z.string(),
    score: z.number().min(0).max(4).nullable(),
    evidenceIds: z.array(z.string()),
  }).strict()),
  strengths: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()) }).strict()),
  missingQualifications: z.array(z.object({ criterionId: z.string().uuid(), explanation: z.string(), evidenceIds: z.array(z.string()) }).strict()),
  uncertainties: z.array(z.object({ detail: z.string(), evidenceIds: z.array(z.string()) }).strict()),
  overallAssessment: z.string(),
  calculatedScore: z.number().min(0).max(100).nullable(),
  assessedWeight: z.number().int().min(0).max(100),
  unassessedWeight: z.number().int().min(0).max(100),
  fairnessWarnings: z.array(z.string()),
  scoringVersion: z.string(),
  evidence: z.array(evaluationEvidenceReferenceSchema),
}).strict();

export type EvaluationRubric = z.infer<typeof evaluationRubricSchema>;
export type EvaluationModelOutput = z.infer<typeof evaluationModelOutputSchema>;
export type EvaluationResult = z.infer<typeof evaluationResultSchema>;
