import { z } from "zod";

export const profileEvidenceQuoteSchema = z.object({
  page: z.number().int().positive(),
  quote: z.string().trim().min(1).max(2_000),
}).strict();

const fieldSchema = z.object({
  value: z.string().trim().min(1).max(10_000),
  evidence: z.array(profileEvidenceQuoteSchema).min(1).max(10),
}).strict();

const itemSchema = z.object({
  value: z.string().trim().min(1).max(2_000),
  evidence: z.array(profileEvidenceQuoteSchema).min(1).max(10),
}).strict();

const optionalFieldSchema = fieldSchema.nullable();

export const resumeProfileExtractionSchema = z.object({
  personalProfessional: z.object({
    candidateName: optionalFieldSchema,
    email: optionalFieldSchema,
    phone: optionalFieldSchema,
    location: optionalFieldSchema,
    headline: optionalFieldSchema,
    summary: optionalFieldSchema,
  }).strict(),
  education: z.array(z.object({
    institution: optionalFieldSchema,
    degree: optionalFieldSchema,
    fieldOfStudy: optionalFieldSchema,
    startDate: optionalFieldSchema,
    endDate: optionalFieldSchema,
    grade: optionalFieldSchema,
  }).strict()),
  experience: z.array(z.object({
    employer: optionalFieldSchema,
    jobTitle: optionalFieldSchema,
    startDate: optionalFieldSchema,
    endDate: optionalFieldSchema,
    responsibilities: z.array(itemSchema),
    achievements: z.array(itemSchema),
    technologies: z.array(itemSchema),
  }).strict()),
  skills: z.array(z.object({
    name: fieldSchema,
    category: z.enum(["technical", "language", "framework", "tool", "domain", "other"]),
    proficiency: optionalFieldSchema,
  }).strict()),
  projects: z.array(z.object({
    name: optionalFieldSchema,
    description: optionalFieldSchema,
    role: optionalFieldSchema,
    technologies: z.array(itemSchema),
    contributions: z.array(itemSchema),
    outcomes: z.array(itemSchema),
  }).strict()),
  certifications: z.array(z.object({ name: optionalFieldSchema, issuer: optionalFieldSchema, date: optionalFieldSchema }).strict()),
  additional: z.object({
    publications: z.array(itemSchema),
    awards: z.array(itemSchema),
    languages: z.array(itemSchema),
    relevantLinks: z.array(itemSchema),
  }).strict(),
  uncertainty: z.array(z.object({ field: z.string().trim().min(1).max(200), detail: z.string().trim().min(1).max(1_000), evidence: z.array(profileEvidenceQuoteSchema).max(10) }).strict()),
  missingInformation: z.array(z.object({ field: z.string().trim().min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict()),
  inferences: z.array(z.object({ field: z.string().trim().min(1).max(200), value: z.string().trim().min(1).max(1_000) }).strict()),
}).strict();

function compactModelSchema(schema: z.ZodTypeAny): z.ZodTypeAny {
  if (schema instanceof z.ZodObject) {
    const shape = Object.fromEntries(Object.entries(schema.shape).map(([key, value]) => [key, compactModelSchema(value)]));
    return z.object(shape);
  }
  if (schema instanceof z.ZodArray) return z.array(compactModelSchema(schema.element as z.ZodTypeAny));
  if (schema instanceof z.ZodNullable) return compactModelSchema(schema.unwrap() as z.ZodTypeAny).nullable();
  if (schema instanceof z.ZodString) return z.string();
  return schema;
}

/**
 * Keep the model-facing shape complete while omitting descriptive string/array
 * constraints and strict-object metadata that consume provider prompt tokens.
 * The full schema above remains the authoritative validator after model output.
 */
export const resumeProfileExtractionModelSchema = compactModelSchema(resumeProfileExtractionSchema) as z.ZodType<ResumeProfileExtraction>;

export const evidenceExtractionMethodSchema = z.enum(["pdf_text", "ocr"]);

export const storedEvidenceSchema = z.object({
  documentId: z.string().uuid().optional(),
  documentVersion: z.number().int().positive().optional(),
  answerId: z.string().uuid().optional(),
  answerVersion: z.number().int().positive().optional(),
  questionId: z.string().uuid().optional(),
  questionText: z.string().max(10_000).optional(),
  page: z.number().int().positive().optional(),
  section: z.string().max(300).optional(),
  extractionMethod: evidenceExtractionMethodSchema.optional(),
  confidence: z.number().min(0).max(100).optional(),
  quote: z.string().min(1).max(2_000).optional(),
  span: z.object({ start: z.number().int().nonnegative(), end: z.number().int().positive() }).strict().optional(),
}).strict().superRefine((evidence, context) => {
  const hasDocument = Boolean(evidence.documentId);
  const hasAnswer = Boolean(evidence.answerId);
  if (Number(hasDocument) + Number(hasAnswer) !== 1) context.addIssue({ code: "custom", message: "Evidence must reference exactly one document or answer." });
  if (hasDocument && (!evidence.documentVersion || !evidence.page || !evidence.extractionMethod || !evidence.span)) {
    context.addIssue({ code: "custom", message: "Document evidence requires a version, page, extraction method, and source span." });
  }
  if (hasAnswer && (!evidence.questionId || !evidence.questionText || !evidence.answerVersion)) {
    context.addIssue({ code: "custom", message: "Answer evidence requires question identity/text and answer version." });
  }
  if (evidence.span && evidence.span.end <= evidence.span.start) context.addIssue({ code: "custom", path: ["span"], message: "Evidence span end must be after its start." });
});

const supportedFieldSchema = z.object({
  value: z.string().min(1),
  kind: z.enum(["extracted_claim", "deterministic_fact", "inference"]),
  evidence: z.array(storedEvidenceSchema).min(1),
}).strict();

const profileItemSchema = z.object({
  values: z.record(z.string(), supportedFieldSchema.nullable()),
  kind: z.enum(["extracted_claim", "deterministic_fact", "inference"]),
  evidence: z.array(storedEvidenceSchema).min(1),
  derived: z.record(z.string(), z.number().finite()).default({}),
}).strict();

export const storedResumeProfileSchema = z.object({
  schemaVersion: z.literal(2),
  personalProfessional: z.record(z.string(), supportedFieldSchema.nullable()),
  education: z.array(profileItemSchema),
  experience: z.array(profileItemSchema),
  skills: z.array(profileItemSchema),
  projects: z.array(profileItemSchema),
  certifications: z.array(profileItemSchema),
  additional: z.record(z.string(), z.array(profileItemSchema)),
  uncertainty: z.array(z.object({ field: z.string(), detail: z.string(), evidence: z.array(storedEvidenceSchema) }).strict()),
  missingInformation: z.array(z.object({ field: z.string(), reason: z.string() }).strict()),
  inferences: z.array(z.object({ field: z.string(), value: z.string() }).strict()),
  processing: z.object({ jobId: z.string().uuid(), pipelineVersion: z.string(), modelId: z.string().nullable(), promptVersion: z.string(), createdAt: z.string().datetime() }).strict(),
}).strict();

export type ResumeProfileExtraction = z.infer<typeof resumeProfileExtractionSchema>;
export type StoredResumeProfile = z.infer<typeof storedResumeProfileSchema>;
export type StoredProfileEvidence = z.infer<typeof storedEvidenceSchema>;
