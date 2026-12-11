import { z } from "zod";
import { storedResumeProfileSchema } from "./resume-profile.ts";

export const processingStages = ["queued", "validating", "extracting_text", "detecting_scanned_pages", "performing_ocr", "normalizing", "extracting_profile", "validating_evidence", "completed"] as const;
export const processingStatuses = ["queued", "processing", "partially_completed", "completed", "retryable_failure", "failed", "cancelled"] as const;
export const processingPageStatuses = ["digital_text", "ocr_text", "no_text", "failed"] as const;
export const processingErrorCodes = ["invalid_pdf", "encrypted_pdf", "page_limit_exceeded", "document_too_large", "text_limit_exceeded", "ocr_unavailable", "ocr_failed", "ai_unavailable", "ai_failed", "profile_invalid", "processing_timeout", "storage_unavailable", "unknown"] as const;

export const processingStatusSchema = z.enum(processingStatuses);
export const processingStageSchema = z.enum(processingStages);

export const processingRetrySchema = z.object({ reason: z.string().trim().min(1).max(300).optional() }).strict();

export const processingPageSummarySchema = z.object({
  pageNumber: z.number().int().positive(),
  status: z.enum(processingPageStatuses),
  method: z.enum(["pdf_text", "ocr"]).nullable(),
  confidence: z.number().min(0).max(100).nullable(),
  errorCode: z.enum(processingErrorCodes).nullable(),
}).strict();

export const processingProfileSnapshotSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().positive(),
  profile: storedResumeProfileSchema,
  createdAt: z.string().datetime(),
}).strict();

export const processingJobViewSchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
  status: processingStatusSchema,
  stage: processingStageSchema,
  attemptCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  errorCode: z.enum(processingErrorCodes).nullable(),
  message: z.string().max(500).nullable(),
  pages: z.array(processingPageSummarySchema),
  profiles: z.array(processingProfileSnapshotSchema),
}).strict();

export type ProcessingStatus = z.infer<typeof processingStatusSchema>;
export type ProcessingStage = z.infer<typeof processingStageSchema>;
export type ProcessingErrorCode = (typeof processingErrorCodes)[number];
export type ProcessingJobView = z.infer<typeof processingJobViewSchema>;
