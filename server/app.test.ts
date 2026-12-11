import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "./app.ts";

const server = createApiServer({ environment: "test", databaseReady: async () => true });
const unavailableDatabaseServer = createApiServer({ environment: "test", databaseReady: async () => false });
let baseUrl = "";
let unavailableBaseUrl = "";

before(async () => {
  await Promise.all([
    new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)),
    new Promise<void>((resolve) => unavailableDatabaseServer.listen(0, "127.0.0.1", resolve)),
  ]);
  const address = server.address();
  const unavailableAddress = unavailableDatabaseServer.address();
  if (!address || typeof address === "string" || !unavailableAddress || typeof unavailableAddress === "string") throw new Error("Expected TCP addresses");
  baseUrl = `http://127.0.0.1:${address.port}`;
  unavailableBaseUrl = `http://127.0.0.1:${unavailableAddress.port}`;
});

after(async () => {
  await Promise.all([
    new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    new Promise<void>((resolve, reject) => unavailableDatabaseServer.close((error) => error ? reject(error) : resolve())),
  ]);
});

test("GET /api/health reports application, environment and server timestamp", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.status, "ok");
  assert.equal(body.data.application, "Resume Mountain");
  assert.equal(body.data.environment, "test");
  assert.ok(Number.isFinite(Date.parse(body.data.timestamp)));
});

test("GET /api/ready reports ready when database connectivity succeeds", async () => {
  const response = await fetch(`${baseUrl}/api/ready`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, data: { status: "ready", dependencies: { database: "available" } } });
});

test("GET /api/ready returns 503 and identifies unavailable database dependency", async () => {
  const response = await fetch(`${unavailableBaseUrl}/api/ready`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: {
      code: "not_ready",
      message: "A required service dependency is unavailable.",
      details: { dependencies: { database: "unavailable" } },
    },
  });
});

test("GET /api/health remains live when database connectivity fails", async () => {
  const response = await fetch(`${unavailableBaseUrl}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.status, "ok");
});

test("unknown API paths use the common error envelope", async () => {
  const response = await fetch(`${baseUrl}/api/not-yet-implemented`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: { code: "not_found", message: "The requested API route was not found." },
  });
});
