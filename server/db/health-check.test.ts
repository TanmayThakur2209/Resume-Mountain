import assert from "node:assert/strict";
import { test } from "node:test";
import { isDatabaseAvailable } from "./health-check.ts";

test("database health check succeeds when SELECT 1 succeeds", async () => {
  const pool = { query: async () => ({ rows: [{ "?column?": 1 }] }) };
  assert.equal(await isDatabaseAvailable(pool as never), true);
});

test("database health check reports unavailable without a pool or when PostgreSQL rejects the query", async () => {
  assert.equal(await isDatabaseAvailable(undefined), false);
  const pool = { query: async () => { throw new Error("private connection details"); } };
  assert.equal(await isDatabaseAvailable(pool as never), false);
});
