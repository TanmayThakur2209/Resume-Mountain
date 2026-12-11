import { z } from "zod";
import { parseServerEnvironment } from "../lib/env.ts";
import { parseDatabaseConfig } from "./config.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { seedLocalDevelopmentIdentity } from "./seed-local-service.ts";

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("Local bootstrap is disabled in production.");
  const environment = parseServerEnvironment();
  if (environment.AUTH_PROVIDER !== "local-development") {
    throw new Error("Local bootstrap is disabled outside local development.");
  }
  const organization = z.object({
    LOCAL_AUTH_ORGANIZATION_NAME: z.string().trim().min(1).max(200),
    LOCAL_AUTH_ORGANIZATION_SLUG: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  }).parse(process.env);
  const database = initializeDatabase(parseDatabaseConfig());
  try {
    const result = await seedLocalDevelopmentIdentity(database.db, {
      userId: environment.LOCAL_AUTH_USER_ID,
      organizationId: environment.LOCAL_AUTH_TENANT_ID,
      email: environment.LOCAL_AUTH_EMAIL,
      displayName: environment.LOCAL_AUTH_DISPLAY_NAME,
      role: environment.LOCAL_AUTH_ROLE,
      organizationName: organization.LOCAL_AUTH_ORGANIZATION_NAME,
      organizationSlug: organization.LOCAL_AUTH_ORGANIZATION_SLUG,
    });
    console.info(result === "created" ? "Seeded the first local development identity and organization." : "Local development identity is already seeded; no changes were made.");
  } finally {
    await closeDatabasePool();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Local development bootstrap failed.");
  process.exitCode = 1;
});
