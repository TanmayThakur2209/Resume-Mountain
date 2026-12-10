import { z } from "zod";

export const roleSchema = z.enum(["owner", "admin", "manager"]);

export const authUserSchema = z.object({
  userId: z.string().min(1),
  tenantId: z.string().min(1),
  email: z.email(),
  displayName: z.string().min(1),
  role: roleSchema,
});

export const authenticatedIdentitySchema = authUserSchema.extend({ sessionId: z.string().uuid() });
export const authMeResponseSchema = z.object({ ok: z.literal(true), data: authenticatedIdentitySchema });
export const loginRequestSchema = z.object({
  email: z.email().transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(512),
}).strict();

export type AuthRole = z.infer<typeof roleSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthenticatedIdentity = z.infer<typeof authenticatedIdentitySchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
