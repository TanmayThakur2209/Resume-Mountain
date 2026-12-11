import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { test } from "node:test";
import { ApiError } from "../lib/api-error.ts";
import { enforcePublicSubmissionRateLimit, resetPublicSubmissionRateLimitsForTests } from "./public-rate-limit.ts";

const request = (remoteAddress: string) => ({ socket: { remoteAddress } }) as IncomingMessage;

test("public intake rate limit is bounded per opaque project identifier and remote address", () => {
  resetPublicSubmissionRateLimitsForTests();
  const now = 1_800_000_000_000;
  for (let index = 0; index < 10; index++) enforcePublicSubmissionRateLimit(request("127.0.0.1"), "project-a", now);
  assert.throws(() => enforcePublicSubmissionRateLimit(request("127.0.0.1"), "project-a", now), (error: unknown) => error instanceof ApiError && error.status === 429);
  assert.doesNotThrow(() => enforcePublicSubmissionRateLimit(request("127.0.0.2"), "project-a", now));
  assert.doesNotThrow(() => enforcePublicSubmissionRateLimit(request("127.0.0.1"), "project-b", now));
  assert.doesNotThrow(() => enforcePublicSubmissionRateLimit(request("127.0.0.1"), "project-a", now + 3_600_001));
  resetPublicSubmissionRateLimitsForTests();
});
