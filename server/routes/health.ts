import type { IncomingMessage, ServerResponse } from "node:http";
import { getHealth, getReadiness } from "../services/health-service.ts";
import { ApiError } from "../lib/api-error.ts";

export async function handleHealthRoute(
  request: IncomingMessage,
  response: ServerResponse,
  application: string,
  environment: string,
  databaseReady: () => Promise<boolean>,
): Promise<boolean> {
  if (request.method !== "GET") return false;
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (path === "/api/health") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, data: getHealth(application, environment) }));
    return true;
  }

  if (path === "/api/ready") {
    let available = false;
    try { available = await databaseReady(); } catch { available = false; }
    if (!available) {
      throw new ApiError(503, "not_ready", "A required service dependency is unavailable.", {
        dependencies: { database: "unavailable" },
      });
    }
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, data: getReadiness() }));
    return true;
  }

  return false;
}
