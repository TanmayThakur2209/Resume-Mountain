import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { handleApiError } from "./error-handler.ts";
import { StorageError } from "../storage/types.ts";

function captureError(error: unknown, environment?: string) {
  let statusCode = 0;
  let body = "";
  const response = {
    headersSent: false,
    writeHead(status: number) { statusCode = status; return this; },
    end(value: string) { body = value; return this; },
    destroy() { return this; },
  };
  handleApiError(error, response as never, environment);
  return { statusCode, body: JSON.parse(body) as unknown };
}

test("Zod validation failures map to the standard client error response", () => {
  let validationError: unknown;
  try { z.string().parse(42); } catch (error) { validationError = error; }
  const response = captureError(validationError);
  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { ok: false, error: { code: "invalid_request", message: "Request data did not match the expected schema." } });
});

test("unexpected failures map to a non-sensitive standard server error response", () => {
  const response = captureError(new Error("sensitive internal details"));
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, { ok: false, error: { code: "internal_error", message: "An unexpected server error occurred." } });
  assert.equal(JSON.stringify(response.body).includes("sensitive internal details"), false);
});

test("development logs include an unexpected error stack while the response remains redacted", () => {
  const original = console.error;
  const logs: string[] = [];
  console.error = (message?: unknown) => { logs.push(String(message)); };
  try {
    const failure = new Error("database transaction failed\nparams: private@example.test, private-value");
    const response = captureError(failure, "development");
    assert.equal(response.statusCode, 500);
    assert.equal(JSON.stringify(response.body).includes("database transaction failed"), false);
    const trace = logs.map((log) => JSON.parse(log) as { type?: string; traces?: string[] }).find((log) => log.type === "api_error_development_trace");
    assert.ok(trace?.traces?.[0]?.includes("database transaction failed"));
    assert.ok(trace?.traces?.[0]?.includes("error-handler.test.ts"));
    assert.ok(trace?.traces?.[0]?.includes("params: [redacted]"));
    assert.equal(trace?.traces?.[0]?.includes("private@example.test"), false);
  } finally {
    console.error = original;
  }
});

test("production logs do not include internal error stacks", () => {
  const original = console.error;
  const logs: string[] = [];
  console.error = (message?: unknown) => { logs.push(String(message)); };
  try {
    const response = captureError(new Error("production internal details"), "production");
    assert.equal(response.statusCode, 500);
    assert.equal(logs.some((log) => log.includes("production internal details")), false);
  } finally {
    console.error = original;
  }
});

test("invalid and oversized PDFs map to safe client errors", () => {
  const invalid = captureError(new StorageError("invalid_file"));
  assert.equal(invalid.statusCode, 400);
  assert.equal((invalid.body as { error: { code: string } }).error.code, "invalid_file");
  const oversized = captureError(new StorageError("too_large"));
  assert.equal(oversized.statusCode, 413);
  assert.equal((oversized.body as { error: { code: string } }).error.code, "file_too_large");
});
