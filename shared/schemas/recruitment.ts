import { z } from "zod";
import { applicationQuestionInputSchema } from "./application-data.ts";

export const projectModeSchema = z.enum(["public", "private"]);
export const projectStatusSchema = z.enum(["draft", "active", "on_hold", "closed", "archived"]);
export const applicationStatusSchema = z.enum(["received", "in_review", "shortlisted", "interviewing", "offered", "hired", "rejected", "withdrawn"]);
export const employmentTypeSchema = z.enum(["full_time", "part_time", "contract", "temporary", "internship"]);
export const workArrangementSchema = z.enum(["on_site", "hybrid", "remote"]);

const forbiddenCriterionTerms = /\b(age|date of birth|gender|sex|race|ethnicity|religion|disability|disabled|marital status|pregnan\w*|nationality|citizenship|sexual orientation|caste|veteran status|college prestige|university prestige|school ranking|(?:career|employment) gaps?)\b/i;
export const jobCriterionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2_000),
  importance: z.enum(["essential", "important", "useful"]),
}).strict().superRefine((criterion, context) => {
  const text = `${criterion.name} ${criterion.description}`;
  if (forbiddenCriterionTerms.test(text)) context.addIssue({ code: "custom", path: ["name"], message: "Criteria must be job-related and cannot use protected attributes, college prestige, or career gaps." });
});

export const projectConfigurationSchema = z.object({
  jobTitle: z.string().trim().min(1).max(200),
  department: z.string().trim().max(120).nullable().default(null),
  employmentType: employmentTypeSchema.default("full_time"),
  workArrangement: workArrangementSchema.default("hybrid"),
  location: z.string().trim().max(200).nullable().default(null),
  jobDescription: z.string().trim().max(30_000).default(""),
  responsibilities: z.array(z.string().trim().min(1).max(1_000)).max(50).default([]),
  requiredQualifications: z.array(z.string().trim().min(1).max(1_000)).max(50).default([]),
  preferredQualifications: z.array(z.string().trim().min(1).max(1_000)).max(50).default([]),
  experienceMinimumYears: z.number().min(0).max(80).nullable().default(null),
  experienceMaximumYears: z.number().min(0).max(80).nullable().default(null),
  educationRequirements: z.array(z.string().trim().min(1).max(1_000)).max(20).default([]),
  applicationDeadline: z.iso.datetime().nullable().default(null),
  criteria: z.array(jobCriterionSchema).max(40).default([]),
}).strict().superRefine((configuration, context) => {
  if (configuration.experienceMinimumYears !== null && configuration.experienceMaximumYears !== null && configuration.experienceMinimumYears > configuration.experienceMaximumYears) {
    context.addIssue({ code: "custom", path: ["experienceMaximumYears"], message: "Maximum experience must be greater than or equal to minimum experience." });
  }
  if (new Set(configuration.criteria.map((criterion) => criterion.id)).size !== configuration.criteria.length) {
    context.addIssue({ code: "custom", path: ["criteria"], message: "Criterion IDs must be unique." });
  }
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4_000).nullable().default(null),
  recruitmentMode: projectModeSchema,
  configuration: projectConfigurationSchema.optional(),
}).strict();

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(4_000).nullable().optional(),
  configuration: projectConfigurationSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one project field to update.");

export const projectListQuerySchema = z.object({
  search: z.string().trim().max(200).default(""),
  status: projectStatusSchema.optional(),
  mode: projectModeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export const setProjectStatusSchema = z.object({ status: projectStatusSchema }).strict();
export const projectMembershipInputSchema = z.object({ userId: z.string().uuid(), role: z.enum(["project_manager", "reviewer", "viewer"]) }).strict();
export const questionInputSchema = applicationQuestionInputSchema;
export const reorderQuestionsSchema = z.object({ questionIds: z.array(z.string().uuid()).max(100) }).strict();

export const publicApplicationSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(320),
  phone: z.string().trim().max(40).nullable().optional(),
  answers: z.array(z.object({ questionId: z.string().uuid(), value: z.unknown() }).strict()).max(100),
  configurationVersion: z.number().int().positive(),
  idempotencyKey: z.string().uuid(),
  resume: z.object({ filename: z.string().min(1).max(255), mimeType: z.string().max(127).optional(), base64: z.string().min(1).max(30_000_000) }).strict(),
}).strict();

export const createImportSessionSchema = z.object({}).strict();
export const importUploadSchema = z.object({
  uploadKey: z.string().uuid(),
  filename: z.string().min(1).max(255),
  mimeType: z.string().max(127).optional(),
  base64: z.string().min(1).max(30_000_000),
}).strict();
export const updateImportRecordSchema = z.object({
  candidateName: z.string().trim().max(200).nullable().optional(),
  candidateEmail: z.email().max(320).nullable().optional(),
  candidatePhone: z.string().trim().max(40).nullable().optional(),
  sourceInformation: z.string().trim().max(300).nullable().optional(),
  managerNotes: z.string().trim().max(20_000).nullable().optional(),
  existingCandidateId: z.string().uuid().nullable().optional(),
}).strict();
export const confirmImportSchema = z.object({ recordIds: z.array(z.string().uuid()).min(1).max(100) }).strict();
export const noteInputSchema = z.object({ body: z.string().trim().min(1).max(20_000) }).strict();
export const statusChangeSchema = z.object({ status: applicationStatusSchema }).strict();
export const duplicateReviewSchema = z.object({ decision: z.enum(["confirmed", "dismissed"]) }).strict();
export const applicationListQuerySchema = z.object({
  projectId: z.string().uuid().optional(),
  search: z.string().trim().max(200).default(""),
  status: applicationStatusSchema.optional(),
  source: z.enum(["public_application", "private_upload", "manager_added"]).optional(),
  sortBy: z.enum(["appliedAt", "candidateName", "status"]).default("appliedAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).strict();

export type ProjectConfiguration = z.infer<typeof projectConfigurationSchema>;
