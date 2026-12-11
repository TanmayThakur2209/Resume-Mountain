import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";
import type { DatabaseConfig } from "./config.ts";
import { ApiError } from "../lib/api-error.ts";

export interface DatabaseClient {
  pool: Pool;
  db: NodePgDatabase<typeof schema>;
}

let databaseClient: DatabaseClient | undefined;
let configuredConnectionString: string | undefined;

export function initializeDatabase(config: DatabaseConfig): DatabaseClient {
  if (databaseClient) {
    if (configuredConnectionString !== config.connectionString) {
      throw new Error("The database pool has already been initialized with different configuration.");
    }
    return databaseClient;
  }

  const pool = new Pool({
    connectionString: config.connectionString,
    max: config.poolMax,
    idleTimeoutMillis: config.idleTimeoutMillis,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    query_timeout: config.queryTimeoutMillis,
    statement_timeout: config.statementTimeoutMillis,
    application_name: "resume-mountain-api",
  });
  pool.on("error", (error: Error & { code?: string }) => {
    console.error(JSON.stringify({ type: "database_pool_error", code: error.code ?? "unknown" }));
  });

  databaseClient = { pool, db: drizzle({ client: pool, schema }) };
  configuredConnectionString = config.connectionString;
  return databaseClient;
}

export function getDatabase(): NodePgDatabase<typeof schema> {
  if (!databaseClient) throw new ApiError(503, "database_unavailable", "The database is not configured or is unavailable.");
  return databaseClient.db;
}

export function getDatabasePool(): Pool | undefined {
  return databaseClient?.pool;
}

export async function closeDatabasePool(): Promise<void> {
  const current = databaseClient;
  databaseClient = undefined;
  configuredConnectionString = undefined;
  if (current) await current.pool.end();
}
