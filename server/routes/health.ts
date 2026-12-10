import type { IncomingMessage, ServerResponse } from "node:http";
import { getHealth, getReadiness } from "../services/health-service.ts";

export function handleHealthRoute(
  request: IncomingMessage,
  response: ServerResponse,
  application: string,
  environment: string,
): boolean {
  if (request.method !== "GET") return false;
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (path === "/api/health") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, data: getHealth(application, environment) }));
    return true;
  }

  if (path === "/api/ready") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ ok: true, data: getReadiness() }));
    return true;
  }

  return false;
}
