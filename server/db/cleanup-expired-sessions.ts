import { parseServerEnvironment } from "../lib/env.ts";
import { parseDatabaseConfig } from "./config.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { PostgresAuthSessionStore } from "./repositories/auth-sessions.ts";

async function main(): Promise<void> {
  parseServerEnvironment();
  initializeDatabase(parseDatabaseConfig());
  try {
    const store = new PostgresAuthSessionStore();
    let deleted = 0;
    let batch = 0;
    do {
      batch = await store.cleanupExpired!(new Date(), 500);
      deleted += batch;
    } while (batch === 500);
    console.info(`Removed ${deleted} expired authentication session record(s).`);
  } finally {
    await closeDatabasePool();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Expired session cleanup failed.");
  process.exitCode = 1;
});
