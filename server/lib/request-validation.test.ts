import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { ApiError } from "./api-error.ts";
import { validateRequest } from "./request-validation.ts";

test("request schemas return validated input", () => {
  const schema = z.object({ name: z.string().min(1) });
  assert.deepEqual(validateRequest(schema, { name: "Manager" }), { name: "Manager" });
});

test("invalid request schemas produce the standard 400 API error", () => {
  const schema = z.object({ name: z.string().min(1) });
  assert.throws(
    () => validateRequest(schema, { name: "" }),
    (error: unknown) => error instanceof ApiError && error.status === 400 && error.code === "invalid_request",
  );
});
