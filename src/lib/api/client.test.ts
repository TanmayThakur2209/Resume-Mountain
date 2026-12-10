import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiClientError, createApiClient } from "./client.ts";

test("API client extracts the typed data field from JSON success responses", async () => {
  const client = createApiClient({
    baseUrl: "",
    fetcher: async (input, init) => {
      assert.equal(input, "/api/ready");
      assert.equal(init?.method, "GET");
      return Response.json({ ok: true, data: { status: "ready" } });
    },
  });
  assert.deepEqual(await client.get<{ status: string }>("/api/ready"), { status: "ready" });
});

test("API client preserves server error code and message", async () => {
  const client = createApiClient({
    fetcher: async () => Response.json({ ok: false, error: { code: "invalid_request", message: "Invalid input" } }, { status: 400 }),
  });
  await assert.rejects(client.get("/api/anything"), (error: unknown) =>
    error instanceof ApiClientError && error.status === 400 && error.code === "invalid_request" && error.message === "Invalid input",
  );
});

test("API client sends JSON with cookie credentials for authenticated requests", async () => {
  const client = createApiClient({
    fetcher: async (_input, init) => {
      assert.equal(init?.method, "POST");
      assert.equal(init?.credentials, "include");
      assert.match(new Headers(init?.headers).get("content-type") ?? "", /application\/json/);
      assert.deepEqual(JSON.parse(String(init?.body)), { email: "manager@example.test", password: "not-a-real-secret" });
      return Response.json({ ok: true, data: { sessionId: "session-id" } });
    },
  });
  assert.deepEqual(await client.post("/api/auth/login", { email: "manager@example.test", password: "not-a-real-secret" }), { sessionId: "session-id" });
});

test("API client reports malformed JSON and unreachable API responses", async () => {
  const malformedClient = createApiClient({ fetcher: async () => new Response("not json", { status: 200 }) });
  await assert.rejects(malformedClient.get("/api/health"), (error: unknown) => error instanceof ApiClientError && error.code === "invalid_response");

  const offlineClient = createApiClient({ fetcher: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(offlineClient.get("/api/health"), (error: unknown) => error instanceof ApiClientError && error.code === "network_error");
});
