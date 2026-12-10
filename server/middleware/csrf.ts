import type { IncomingMessage } from "node:http";
import { ApiError } from "../lib/api-error.ts";

export function requireSameOriginRequest(request: IncomingMessage, expectedOrigin: string | undefined): void {
  const origin = request.headers.origin;
  const fetchSite = request.headers["sec-fetch-site"];
  if (!expectedOrigin || !origin || origin !== expectedOrigin || fetchSite === "cross-site") {
    throw new ApiError(403, "origin_not_allowed", "This request did not come from the configured application origin.");
  }
}
