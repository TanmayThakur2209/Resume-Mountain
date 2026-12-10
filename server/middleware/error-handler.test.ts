import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { handleApiError } from "./error-handler.ts";

function captureError(error: unknown) {
  let statusCode = 0;
  let body = "";
  const response = {
    headersSent: false,
    writeHead(status: number) { statusCode = status; return this; },
    end(value: string) { body = value; return this; },
    destroy() { return this; },
  };
  handleApiError(error, response as never);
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
