import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { ApiError } from "../lib/api-error.ts";

interface WindowCounter { startedAt: number; count: number }
const counters = new Map<string, WindowCounter>();
const windowMs = 60 * 60 * 1000;
const maxAttempts = 10;
const maxTrackedKeys = 10_000;

export function enforcePublicSubmissionRateLimit(request: IncomingMessage, publicId: string, now = Date.now()): void {
  const address = request.socket.remoteAddress ?? "unknown";
  const key = createHash("sha256").update(`${publicId}:${address}`).digest("hex");
  for (const [existingKey, value] of counters) if (now - value.startedAt >= windowMs) counters.delete(existingKey);
  const current = counters.get(key);
  if (!current || now - current.startedAt >= windowMs) {
    counters.set(key, { startedAt: now, count: 1 });
    return;
  }
  if (counters.size >= maxTrackedKeys && !current) throw new ApiError(429, "submission_rate_limited", "Too many submissions were received. Please try again later.");
  if (current.count >= maxAttempts) throw new ApiError(429, "submission_rate_limited", "Too many submissions were received. Please try again later.");
  current.count += 1;
}

export function resetPublicSubmissionRateLimitsForTests(): void { counters.clear(); }
