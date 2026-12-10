import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApiServer } from "./app.ts";

const server = createApiServer({ environment: "test" });
let baseUrl = "";

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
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

test("GET /api/ready reports readiness without asserting a database connection", async () => {
  const response = await fetch(`${baseUrl}/api/ready`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, data: { status: "ready" } });
});

test("unknown API paths use the common error envelope", async () => {
  const response = await fetch(`${baseUrl}/api/not-yet-implemented`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: { code: "not_found", message: "The requested API route was not found." },
  });
});
