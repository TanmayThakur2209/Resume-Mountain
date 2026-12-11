import type { DatabaseConfig } from "./config.ts";
import { parseDatabaseConfig } from "./config.ts";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { isDatabaseAvailable } from "./health-check.ts";

export interface DatabaseRuntime {
  isReady(): Promise<boolean>;
  close(): Promise<void>;
}

export function createDatabaseRuntime(config: DatabaseConfig | undefined): DatabaseRuntime {
  if (!config) {
    return {
      isReady: async () => false,
      close: async () => {},
    };
  }

  const client = initializeDatabase(config);
  return {
    isReady: () => isDatabaseAvailable(client.pool),
    close: closeDatabasePool,
  };
}

export function configureDatabaseRuntime(environment: NodeJS.ProcessEnv = process.env): DatabaseRuntime {
  let config: DatabaseConfig;
  try {
    config = parseDatabaseConfig(environment);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Database configuration is unavailable.");
    return createDatabaseRuntime(undefined);
  }

  try {
    return createDatabaseRuntime(config);
  } catch {
    console.error("Database pool initialization failed. Connection values are omitted.");
    return createDatabaseRuntime(undefined);
  }
}
