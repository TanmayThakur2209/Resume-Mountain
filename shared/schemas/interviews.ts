import { z } from "zod";

export const interviewTypeSchema = z.enum(["video", "onsite", "phone", "other"]);
export const interviewStatusSchema = z.enum(["scheduled", "completed", "cancelled"]);

export const interviewScheduleSchema = z.object({
  interviewType: interviewTypeSchema,
  scheduledAt: z.iso.datetime(),
  location: z.string().trim().max(500).nullable(),
  meetingLink: z.url().max(1_000).nullable().refine((value) => value === null || ["http:", "https:"].includes(new URL(value).protocol), "Meeting links must use HTTP or HTTPS."),
  interviewerName: z.string().trim().min(1).max(160),
  interviewerEmail: z.email().max(320).nullable(),
  instructions: z.string().trim().max(4_000).nullable(),
}).strict().superRefine((input, context) => {
  if (!input.location && !input.meetingLink) context.addIssue({ code: "custom", path: ["location"], message: "Provide a location or meeting link." });
  if (input.interviewType === "video" && !input.meetingLink) context.addIssue({ code: "custom", path: ["meetingLink"], message: "Video interviews need a valid meeting link." });
  if (input.interviewType === "onsite" && !input.location) context.addIssue({ code: "custom", path: ["location"], message: "Onsite interviews need a location." });
});

export const createInterviewSchema = interviewScheduleSchema.extend({ applicationId: z.string().uuid() }).strict();

const prohibitedRatingTerms = /\b(age|date of birth|gender|sex|race|ethnicity|religion|disability|disabled|marital status|pregnan\w*|nationality|citizenship|sexual orientation|caste|veteran status|college prestige|university prestige|school ranking|(?:career|employment) gaps?|culture fit|native speaker|appearance|personality|family status)\b/i;
const interviewRatingSchema = z.object({
  criterion: z.string().trim().min(1).max(120),
  rating: z.number().int().min(1).max(5),
  notes: z.string().trim().max(1_500).nullable(),
}).strict().superRefine((rating, context) => {
  if (prohibitedRatingTerms.test(rating.criterion)) context.addIssue({ code: "custom", path: ["criterion"], message: "Ratings must use job-related criteria and cannot assess protected traits or obvious proxies." });
});

export const interviewFeedbackSchema = z.object({
  ratings: z.array(interviewRatingSchema).min(1).max(30),
  overallNotes: z.string().trim().max(6_000).nullable(),
}).strict().superRefine((feedback, context) => {
  const criteria = feedback.ratings.map((rating) => rating.criterion.toLocaleLowerCase("en-US"));
  if (new Set(criteria).size !== criteria.length) context.addIssue({ code: "custom", path: ["ratings"], message: "Each job-related criterion can be rated once per feedback entry." });
});

export type InterviewSchedule = z.infer<typeof interviewScheduleSchema>;
export type InterviewFeedback = z.infer<typeof interviewFeedbackSchema>;
