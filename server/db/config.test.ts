import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDatabaseConfig } from "./config.ts";

const testUrl = "postgresql://rm_test:local-test-password@127.0.0.1:5432/resume_mountain_test";

test("database configuration requires a server-side DATABASE_URL", () => {
  assert.throws(() => parseDatabaseConfig({}), /DATABASE_URL/);
});

test("database configuration rejects non-PostgreSQL and incomplete URLs without echoing secrets", () => {
  assert.throws(() => parseDatabaseConfig({ DATABASE_URL: "https://user:private-password@example.test/database" }), (error: unknown) =>
    error instanceof Error && error.message.includes("DATABASE_URL") && !error.message.includes("private-password"),
  );
  assert.throws(() => parseDatabaseConfig({ DATABASE_URL: "postgresql://user:private-password@localhost" }), /DATABASE_URL/);
});

test("local DATABASE_URL must target the configured Compose role and database", () => {
  assert.throws(() => parseDatabaseConfig({
    NODE_ENV: "development",
    POSTGRES_USER: "resume_mountain",
    POSTGRES_DB: "resume_mountain",
    DATABASE_URL: "postgresql://postgres:local-test-password@127.0.0.1:55432/resume_mountain",
  }), /DATABASE_URL does not match.*local PostgreSQL user\/database/);
  assert.throws(() => parseDatabaseConfig({
    NODE_ENV: "development",
    POSTGRES_USER: "resume_mountain",
    POSTGRES_DB: "resume_mountain",
    DATABASE_URL: "postgresql://resume_mountain:local-test-password@127.0.0.1:55432/other_database",
  }), /DATABASE_URL does not match.*local PostgreSQL user\/database/);
  assert.doesNotThrow(() => parseDatabaseConfig({
    NODE_ENV: "development",
    POSTGRES_USER: "resume_mountain",
    POSTGRES_DB: "resume_mountain",
    DATABASE_URL: "postgresql://resume_mountain:local-test-password@127.0.0.1:55432/resume_mountain",
  }));
});

test("database configuration supplies bounded local pool and timeout defaults", () => {
  assert.deepEqual(parseDatabaseConfig({ DATABASE_URL: testUrl }), {
    connectionString: testUrl,
    poolMax: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    queryTimeoutMillis: 10_000,
    statementTimeoutMillis: 10_000,
  });
});

test("database pool tuning values are validated", () => {
  assert.throws(() => parseDatabaseConfig({ DATABASE_URL: testUrl, DATABASE_POOL_MAX: "0" }), /DATABASE_POOL_MAX/);
  assert.throws(() => parseDatabaseConfig({ DATABASE_URL: testUrl, DATABASE_CONNECTION_TIMEOUT_MS: "nope" }), /DATABASE_CONNECTION_TIMEOUT_MS/);
});
