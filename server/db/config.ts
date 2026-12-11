import { z } from "zod";

const databaseUrlSchema = z.string().refine((value) => {
  try {
    const url = new URL(value);
    return (url.protocol === "postgres:" || url.protocol === "postgresql:")
      && Boolean(url.hostname)
      && Boolean(url.username)
      && Boolean(url.password)
      && url.pathname.length > 1;
  } catch {
    return false;
  }
}, "must be a PostgreSQL URL with a host, username, password, and database name");

const databaseEnvironmentSchema = z.object({
  DATABASE_URL: databaseUrlSchema,
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),
  POSTGRES_USER: z.string().optional(),
  POSTGRES_DB: z.string().optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(250).max(30_000).default(5_000),
  DATABASE_QUERY_TIMEOUT_MS: z.coerce.number().int().min(250).max(60_000).default(10_000),
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(250).max(60_000).default(10_000),
});

export interface DatabaseConfig {
  connectionString: string;
  poolMax: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  queryTimeoutMillis: number;
  statementTimeoutMillis: number;
}

export function parseDatabaseConfig(environment: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const parsed = databaseEnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path[0]).filter((name): name is string | number => name !== undefined))];
    throw new Error(`Invalid database configuration: ${names.join(", ") || "DATABASE_URL"}. Values are omitted.`);
  }

  if (parsed.data.NODE_ENV === "development" && parsed.data.POSTGRES_USER && parsed.data.POSTGRES_DB) {
    const url = new URL(parsed.data.DATABASE_URL);
    const configuredUser = decodeURIComponent(url.username);
    const configuredDatabase = decodeURIComponent(url.pathname.slice(1));
    if (configuredUser !== parsed.data.POSTGRES_USER || configuredDatabase !== parsed.data.POSTGRES_DB) {
      throw new Error("DATABASE_URL does not match the configured local PostgreSQL user/database. Values are omitted.");
    }
  }

  return {
    connectionString: parsed.data.DATABASE_URL,
    poolMax: parsed.data.DATABASE_POOL_MAX,
    idleTimeoutMillis: parsed.data.DATABASE_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: parsed.data.DATABASE_CONNECTION_TIMEOUT_MS,
    queryTimeoutMillis: parsed.data.DATABASE_QUERY_TIMEOUT_MS,
    statementTimeoutMillis: parsed.data.DATABASE_STATEMENT_TIMEOUT_MS,
  };
}
