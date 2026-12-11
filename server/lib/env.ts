import { z } from "zod";
import { resolveAIModelConfig } from "../../agent/lib/ai-config.ts";
import { roleSchema } from "../../shared/schemas/auth.ts";

const baseEnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  AUTH_PROVIDER: z.string().optional(),
  APP_BASE_URL: z.string().optional(),
  LOCAL_AUTH_EMAIL: z.string().optional(),
  LOCAL_AUTH_PASSWORD: z.string().optional(),
  LOCAL_AUTH_USER_ID: z.string().optional(),
  LOCAL_AUTH_TENANT_ID: z.string().optional(),
  LOCAL_AUTH_DISPLAY_NAME: z.string().optional(),
  LOCAL_AUTH_ROLE: z.string().optional(),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(604_800).default(28_800),
  AI_PROVIDER: z.string().optional(),
  AI_MODEL: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
});

export interface ServerEnvironment {
  NODE_ENV: "development" | "test";
  API_PORT: number;
  AUTH_PROVIDER: "local-development";
  APP_BASE_URL: string;
  LOCAL_AUTH_EMAIL: string;
  LOCAL_AUTH_PASSWORD: string;
  LOCAL_AUTH_USER_ID: string;
  LOCAL_AUTH_TENANT_ID: string;
  LOCAL_AUTH_DISPLAY_NAME: string;
  LOCAL_AUTH_ROLE: z.infer<typeof roleSchema>;
  SESSION_TTL_SECONDS: number;
  AI_PROVIDER: "gateway" | "groq";
  AI_MODEL: string;
}

function parseEnvironment<TSchema extends z.ZodType>(schema: TSchema, input: unknown): z.infer<TSchema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => issue.path[0]).filter((name): name is string | number => name !== undefined))];
  throw new Error(`Invalid server environment variables: ${names.join(", ") || "configuration"}. Values are omitted.`);
}

export function parseServerEnvironment(input: NodeJS.ProcessEnv = process.env): ServerEnvironment {
  const base = parseEnvironment(baseEnvironmentSchema, input);

  if (base.NODE_ENV === "production") {
    throw new Error("Local development authentication is disabled in production; configure a production AuthProvider before starting the API.");
  }
  if (base.AUTH_PROVIDER !== "local-development") {
    throw new Error("Set AUTH_PROVIDER=local-development explicitly for local API development.");
  }

  const localEnvironmentSchema = z.object({
    APP_BASE_URL: z.url().refine((value) => {
      const url = new URL(value);
      return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    }, "must be a loopback HTTP origin during local development"),
    LOCAL_AUTH_EMAIL: z.email().transform((value) => value.toLowerCase()),
    LOCAL_AUTH_PASSWORD: z.string().min(12),
    LOCAL_AUTH_USER_ID: z.uuid(),
    LOCAL_AUTH_TENANT_ID: z.uuid(),
    LOCAL_AUTH_DISPLAY_NAME: z.string().trim().min(1),
    LOCAL_AUTH_ROLE: roleSchema,
  });
  const local = parseEnvironment(localEnvironmentSchema, base);
  let aiConfig: ReturnType<typeof resolveAIModelConfig>;
  try {
    aiConfig = resolveAIModelConfig(base);
  } catch {
    throw new Error("Invalid server environment variables: AI_PROVIDER, AI_MODEL. Values are omitted.");
  }
  if (aiConfig.provider === "groq" && !base.GROQ_API_KEY?.trim()) {
    throw new Error("Invalid server environment variables: GROQ_API_KEY. Values are omitted.");
  }

  return {
    NODE_ENV: base.NODE_ENV,
    API_PORT: base.API_PORT,
    AUTH_PROVIDER: "local-development",
    ...local,
    APP_BASE_URL: new URL(local.APP_BASE_URL).origin,
    SESSION_TTL_SECONDS: base.SESSION_TTL_SECONDS,
    AI_PROVIDER: aiConfig.provider,
    AI_MODEL: aiConfig.model,
  };
}
