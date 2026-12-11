import { z } from "zod";

export const communicationStatusSchema = z.enum(["draft", "sending", "sent", "simulated", "failed"]);
export const communicationDraftSchema = z.object({
  recipientEmail: z.email().trim().max(320),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(50_000),
}).strict();
export const createCommunicationSchema = communicationDraftSchema.extend({ applicationId: z.string().uuid() }).strict();
export const approveCommunicationSchema = z.object({
  approvalConfirmed: z.literal(true),
  previewHash: z.string().regex(/^[a-f0-9]{64}$/),
  idempotencyKey: z.string().uuid(),
}).strict();
export type CommunicationDraft = z.infer<typeof communicationDraftSchema>;
