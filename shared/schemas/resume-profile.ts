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

const modelFactSchema = z.object({ p: z.string().min(1).max(100), v: z.string().min(1).max(2_000), n: z.number().int().positive(), q: z.string().min(1).max(500), c: z.enum(["technical", "language", "framework", "tool", "domain", "other"]).nullable() });
const modelUncertaintySchema = z.object({ f: z.string().min(1).max(100), d: z.string().min(1).max(500), n: z.number().int().positive().nullable(), q: z.string().min(1).max(300).nullable() });
const modelMissingSchema = z.object({ f: z.string().min(1).max(100), r: z.string().min(1).max(300) });

/** Flat transport shape minimizes structured-output schema cost; canonical validation remains authoritative. */
export const resumeProfileExtractionModelSchema = z.object({ f: z.array(modelFactSchema).max(120).nullable(), u: z.array(modelUncertaintySchema).max(30).nullable(), mi: z.array(modelMissingSchema).max(40).nullable() });

const profileFields: Record<string, string[]> = {
  personalProfessional: ["candidateName", "email", "phone", "location", "headline", "summary"],
  education: ["institution", "degree", "fieldOfStudy", "startDate", "endDate", "grade"],
  experience: ["employer", "jobTitle", "startDate", "endDate"],
  skills: ["name", "proficiency"], projects: ["name", "description", "role"], certifications: ["name", "issuer", "date"],
};
const arrayFields: Record<string, string[]> = { experience: ["responsibilities", "achievements", "technologies"], projects: ["technologies", "contributions", "outcomes"], additional: ["publications", "awards", "languages", "relevantLinks"] };

/** Expand allowlisted flat paths; reject malformed/conflicting claims rather than silently dropping facts. */
export function normalizeResumeProfileExtractionModelOutput(value: unknown): unknown {
  const model = resumeProfileExtractionModelSchema.parse(value);
  const out: any = { personalProfessional: Object.fromEntries(profileFields.personalProfessional!.map((field) => [field, null])), education: [], experience: [], skills: [], projects: [], certifications: [], additional: Object.fromEntries(arrayFields.additional!.map((field) => [field, []])), uncertainty: [], missingInformation: [], inferences: [] };
  const sections: Record<string, Map<number, any>> = {};
  const extras: Record<string, Map<number, any[]>> = {};
  const assign = (row: any, field: string, fact: typeof model.f extends (infer T)[] | null ? T : never) => {
    const claim = { value: fact.v, evidence: [{ page: fact.n, quote: fact.q }] };
    if (row[field] && row[field].value !== claim.value) throw new Error(`Conflicting extracted values for ${field}`);
    if (row[field]) { if (!row[field].evidence.some((item: { page: number; quote: string }) => item.page === fact.n && item.quote === fact.q)) row[field].evidence.push(claim.evidence[0]); } else row[field] = claim;
    if (field === "name" && fact.c) row.category = fact.c;
  };
  for (const fact of model.f ?? []) {
    const personal = /^personalProfessional\.([A-Za-z]+)$/.exec(fact.p);
    const record = /^(education|experience|skills|projects|certifications)\[(\d+)\]\.([A-Za-z]+)$/.exec(fact.p);
    const list = /^(experience|projects)\[(\d+)\]\.(responsibilities|achievements|technologies|contributions|outcomes)\[(\d+)\]$/.exec(fact.p);
    const additional = /^additional\.(publications|awards|languages|relevantLinks)\[(\d+)\]$/.exec(fact.p);
    if (personal) {
      if (!profileFields.personalProfessional!.includes(personal[1]!)) throw new Error(`Unsupported profile field path: ${fact.p}`);
      assign(out.personalProfessional, personal[1]!, fact); continue;
    }
    if (record) {
      const [, section, idx, field] = record;
      if (!profileFields[section!]!.includes(field!)) throw new Error(`Unsupported profile field path: ${fact.p}`);
      const map = sections[section!] ??= new Map(); const row = map.get(Number(idx)) ?? {}; map.set(Number(idx), row); assign(row, field!, fact); continue;
    }
    if (list) {
      const [, section, idx, field, itemIdx] = list;
      if (!arrayFields[section!]!.includes(field!)) throw new Error(`Unsupported profile field path: ${fact.p}`);
      const sectionMap = sections[section!] ??= new Map();
      if (!sectionMap.has(Number(idx))) sectionMap.set(Number(idx), {});
      const key = `${section}.${idx}.${field}`; const map = extras[key] ??= new Map(); const items = map.get(Number(itemIdx)) ?? []; map.set(Number(itemIdx), items);
      items.push({ value: fact.v, evidence: [{ page: fact.n, quote: fact.q }] }); continue;
    }
    if (additional) {
      const [, field, idx] = additional;
      if (!arrayFields.additional!.includes(field!)) throw new Error(`Unsupported profile field path: ${fact.p}`);
      const key = `additional.${field}`; const map = extras[key] ??= new Map(); const items = map.get(Number(idx)) ?? []; map.set(Number(idx), items);
      items.push({ value: fact.v, evidence: [{ page: fact.n, quote: fact.q }] }); continue;
    }
    throw new Error(`Unsupported profile field path: ${fact.p}`);
  }
  for (const section of ["education", "experience", "skills", "projects", "certifications"]) out[section] = [...(sections[section]?.entries() ?? [])].sort(([a], [b]) => a - b).map(([, row]) => row);
  for (const [key, map] of Object.entries(extras)) {
    const [section, idx, field] = key.split("."); const values = [...map.entries()].sort(([a], [b]) => a - b).flatMap(([, rows]) => rows);
    if (section === "additional") out.additional[idx!] = values;
    else { const row = sections[section!]?.get(Number(idx)); if (row) row[field!] = values; }
  }
  out.education = out.education.map((row: any) => Object.fromEntries(profileFields.education!.map((field) => [field, row[field] ?? null])));
  out.experience = out.experience.map((row: any) => Object.fromEntries([...profileFields.experience!, ...arrayFields.experience!].map((field) => [field, row[field] ?? (arrayFields.experience!.includes(field) ? [] : null)])));
  out.skills = out.skills.map((row: any) => ({ name: row.name ?? null, category: row.category ?? "other", proficiency: row.proficiency ?? null }));
  out.projects = out.projects.map((row: any) => Object.fromEntries([...profileFields.projects!, ...arrayFields.projects!].map((field) => [field, row[field] ?? (arrayFields.projects!.includes(field) ? [] : null)])));
  out.certifications = out.certifications.map((row: any) => Object.fromEntries(profileFields.certifications!.map((field) => [field, row[field] ?? null])));
  out.uncertainty = (model.u ?? []).map((item) => ({ field: item.f, detail: item.d, evidence: item.n && item.q ? [{ page: item.n, quote: item.q }] : [] }));
  out.missingInformation = (model.mi ?? []).map((item) => ({ field: item.f, reason: item.r }));
  // Null uncertainty/missing lists are valid empty lists. An empty or null facts
  // list leaves the profile without extractable claims and remains incomplete.
  if (model.f === null || model.f.length === 0) out.missingInformation.push({ field: "extraction.sections", reason: "No resume facts were extracted; review source completeness." });
  return out;
}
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
