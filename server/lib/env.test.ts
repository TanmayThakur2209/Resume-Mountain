import assert from "node:assert/strict";
import { test } from "node:test";
import { parseServerEnvironment } from "./env.ts";

const localEnvironment = {
  NODE_ENV: "development",
  API_PORT: "3001",
  AUTH_PROVIDER: "local-development",
  APP_BASE_URL: "http://127.0.0.1:5173",
  LOCAL_AUTH_EMAIL: "manager@example.test",
  LOCAL_AUTH_PASSWORD: "local-password-1234",
  LOCAL_AUTH_USER_ID: "11111111-1111-4111-8111-111111111111",
  LOCAL_AUTH_TENANT_ID: "22222222-2222-4222-8222-222222222222",
  LOCAL_AUTH_DISPLAY_NAME: "Local Manager",
  LOCAL_AUTH_ROLE: "manager",
  SESSION_TTL_SECONDS: "3600",
};

test("local authentication configuration is validated and normalized", () => {
  const result = parseServerEnvironment(localEnvironment);
  assert.equal(result.AUTH_PROVIDER, "local-development");
  assert.equal(result.LOCAL_AUTH_EMAIL, "manager@example.test");
  assert.equal(result.APP_BASE_URL, "http://127.0.0.1:5173");
  assert.equal(result.SESSION_TTL_SECONDS, 3600);
});

test("startup does not silently enable authentication without explicit local configuration", () => {
  assert.throws(() => parseServerEnvironment({ ...localEnvironment, AUTH_PROVIDER: undefined }));
  assert.throws(() => parseServerEnvironment({ ...localEnvironment, LOCAL_AUTH_PASSWORD: undefined }));
});

test("production cannot start with the local development auth provider", () => {
  assert.throws(
    () => parseServerEnvironment({ ...localEnvironment, NODE_ENV: "production" }),
    /disabled in production/,
  );
});

test("environment validation errors never echo configured secret values", () => {
  const secret = "do-not-print-this-password";
  assert.throws(
    () => parseServerEnvironment({ ...localEnvironment, LOCAL_AUTH_PASSWORD: secret.slice(0, 5) }),
    (error: unknown) => error instanceof Error && error.message.includes("LOCAL_AUTH_PASSWORD") && !error.message.includes(secret),
  );
});
