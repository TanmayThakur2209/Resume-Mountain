import { z } from "zod";

export const healthDataSchema = z.object({
  status: z.literal("ok"),
  application: z.string().min(1),
  environment: z.string().min(1),
  timestamp: z.iso.datetime(),
});

export const readyDataSchema = z.object({
  status: z.literal("ready"),
  dependencies: z.object({ database: z.literal("available") }),
});

export const apiErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const healthResponseSchema = z.object({ ok: z.literal(true), data: healthDataSchema });
export const readyResponseSchema = z.object({ ok: z.literal(true), data: readyDataSchema });
export const errorResponseSchema = z.object({ ok: z.literal(false), error: apiErrorSchema });

export type HealthData = z.infer<typeof healthDataSchema>;
export type ReadyData = z.infer<typeof readyDataSchema>;
export type ApiErrorPayload = z.infer<typeof apiErrorSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadyResponse = z.infer<typeof readyResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
