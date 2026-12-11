import assert from "node:assert/strict";
import { test } from "node:test";
import { closeDatabasePool, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";
import { isDatabaseAvailable } from "./health-check.ts";

test("connects to the configured PostgreSQL instance when DATABASE_URL is provided", {
  skip: process.env.DATABASE_URL ? false : "requires local PostgreSQL; set DATABASE_URL and start the local service",
}, async () => {
  initializeDatabase(parseDatabaseConfig());
  try {
    assert.equal(await isDatabaseAvailable(), true);
  } finally {
    await closeDatabasePool();
  }
});
