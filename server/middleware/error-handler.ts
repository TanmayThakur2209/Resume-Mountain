import type { ServerResponse } from "node:http";
import { ZodError } from "zod";
import { ApiError } from "../lib/api-error.ts";
import { StorageError } from "../storage/types.ts";

export function handleApiError(error: unknown, response: ServerResponse, environment = process.env.NODE_ENV ?? "production"): void {
  if (response.headersSent) {
    response.destroy(error instanceof Error ? error : undefined);
    return;
  }

  const apiError = error instanceof ApiError
    ? error
    : error instanceof StorageError
      ? error.code === "invalid_file"
        ? new ApiError(400, "invalid_file", "Upload a valid PDF document.")
        : error.code === "too_large"
          ? new ApiError(413, "file_too_large", "The PDF exceeds the configured upload limit.")
          : error.code === "not_found"
            ? new ApiError(404, "document_not_found", "The requested document was not found.")
            : new ApiError(500, "storage_unavailable", "The document could not be processed safely.")
    : error instanceof ZodError
      ? new ApiError(400, "invalid_request", "Request data did not match the expected schema.")
      : new ApiError(500, "internal_error", "An unexpected server error occurred.");

  if (apiError.status >= 500) {
    console.error(JSON.stringify({ type: "api_error", code: apiError.code, status: apiError.status }));
    if (environment === "development") {
      const traces: string[] = [];
      const seen = new Set<unknown>();
      let current: unknown = error;
      while (current && !seen.has(current) && traces.length < 5) {
        seen.add(current);
        if (current instanceof Error) {
          traces.push((current.stack ?? `${current.name}: ${current.message}`).replace(/^params:.*$/gm, "params: [redacted]"));
          current = current.cause;
        } else {
          traces.push(String(current));
          current = undefined;
        }
      }
      console.error(JSON.stringify({ type: "api_error_development_trace", traces }));
    }
  }

  response.writeHead(apiError.status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({
    ok: false,
    error: {
      code: apiError.code,
      message: apiError.message,
      ...(apiError.details ? { details: apiError.details } : {}),
    },
  }));
}
