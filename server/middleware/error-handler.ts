import type { ServerResponse } from "node:http";
import { ZodError } from "zod";
import { ApiError } from "../lib/api-error.ts";

export function handleApiError(error: unknown, response: ServerResponse): void {
  if (response.headersSent) {
    response.destroy(error instanceof Error ? error : undefined);
    return;
  }

  const apiError = error instanceof ApiError
    ? error
    : error instanceof ZodError
      ? new ApiError(400, "invalid_request", "Request data did not match the expected schema.")
      : new ApiError(500, "internal_error", "An unexpected server error occurred.");

  if (apiError.status >= 500) {
    console.error(JSON.stringify({ type: "api_error", code: apiError.code, status: apiError.status }));
  }

  response.writeHead(apiError.status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({
    ok: false,
    error: { code: apiError.code, message: apiError.message },
  }));
}
