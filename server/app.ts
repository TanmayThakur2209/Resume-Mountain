import { createServer, type Server } from "node:http";
import type { AuthService } from "./auth/auth-service.ts";
import { handleApiError } from "./middleware/error-handler.ts";
import { logRequest } from "./middleware/request-logger.ts";
import { handleAuthRoute } from "./routes/auth.ts";
import { handleHealthRoute } from "./routes/health.ts";
import { handleRecruitmentRoute, type RecruitmentRouteOptions } from "./routes/recruitment.ts";

export interface ApiServerOptions {
  applicationName?: string;
  environment?: string;
  authService?: AuthService;
  expectedOrigin?: string;
  sessionTtlSeconds?: number;
  databaseReady?: () => Promise<boolean>;
  recruitment?: RecruitmentRouteOptions;
}

export function createApiServer(options: ApiServerOptions = {}): Server {
  const applicationName = options.applicationName ?? "Resume Mountain";
  const environment = options.environment ?? process.env.NODE_ENV ?? "development";

  return createServer((request, response) => {
    const startedAt = Date.now();
    response.once("finish", () => logRequest(request, response, startedAt));

    void (async () => {
      try {
        if (await handleHealthRoute(request, response, applicationName, environment, options.databaseReady ?? (async () => false))) return;
        if (await handleAuthRoute(request, response, {
          authService: options.authService,
          expectedOrigin: options.expectedOrigin,
          secureCookies: environment === "production",
          sessionTtlSeconds: options.sessionTtlSeconds,
        })) return;
        if (options.recruitment && await handleRecruitmentRoute(request, response, options.recruitment)) return;
        response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ ok: false, error: { code: "not_found", message: "The requested API route was not found." } }));
      } catch (error) {
        handleApiError(error, response, environment);
      }
    })();
  });
}
