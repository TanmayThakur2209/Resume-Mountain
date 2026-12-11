import type { Pool } from "pg";
import { getDatabasePool } from "./client.ts";

export async function isDatabaseAvailable(pool: Pick<Pool, "query"> | undefined = getDatabasePool()): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
