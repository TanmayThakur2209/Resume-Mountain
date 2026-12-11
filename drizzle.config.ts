import { defineConfig } from "drizzle-kit";
import { parseDatabaseConfig } from "./server/db/config.ts";

const database = parseDatabaseConfig();

export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema/index.ts",
  out: "./drizzle/migrations",
  dbCredentials: { url: database.connectionString },
});
