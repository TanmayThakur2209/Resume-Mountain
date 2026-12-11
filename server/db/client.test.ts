import assert from "node:assert/strict";
import { test } from "node:test";
import { closeDatabasePool, getDatabase, getDatabasePool, initializeDatabase } from "./client.ts";
import { parseDatabaseConfig } from "./config.ts";

test("database client reuses a single lazy pool and closes it cleanly", async () => {
  const config = parseDatabaseConfig({ DATABASE_URL: "postgresql://rm_test:local-test-password@127.0.0.1:5432/resume_mountain_test" });
  const first = initializeDatabase(config);
  const second = initializeDatabase(config);
  assert.equal(first, second);
  assert.equal(first.pool.totalCount, 0, "creating the pool does not require a database connection");
  assert.equal(getDatabase(), first.db);
  assert.equal(getDatabasePool(), first.pool);
  await closeDatabasePool();
  assert.equal(getDatabasePool(), undefined);
  assert.throws(() => getDatabase(), /not configured/);
});

test("database singleton rejects reinitialization with a different connection string", async () => {
  const first = initializeDatabase(parseDatabaseConfig({ DATABASE_URL: "postgresql://rm_test:local-test-password@127.0.0.1:5432/one" }));
  assert.throws(
    () => initializeDatabase(parseDatabaseConfig({ DATABASE_URL: "postgresql://rm_test:local-test-password@127.0.0.1:5432/two" })),
    /different configuration/,
  );
  assert.equal(getDatabasePool(), first.pool);
  await closeDatabasePool();
});
