import type { IncomingMessage, ServerResponse } from "node:http";

export function logRequest(
  request: IncomingMessage,
  response: ServerResponse,
  startedAt: number,
): void {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  console.info(JSON.stringify({
    type: "http_request",
    method: request.method ?? "UNKNOWN",
    path,
    status: response.statusCode,
    durationMs: Date.now() - startedAt,
  }));
}
