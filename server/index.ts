import { createApiServer } from "./app.ts";
import { parseServerEnvironment } from "./lib/env.ts";
import { AuthService } from "./auth/auth-service.ts";
import { LocalDevelopmentAuthProvider } from "./auth/local-auth-provider.ts";
import { AuthSessionService } from "./auth/session-service.ts";
import { PersistedAuthIdentityRepository } from "./auth/persisted-identity.ts";
import { configureDatabaseRuntime } from "./db/runtime.ts";
import { PostgresAuthSessionStore } from "./db/repositories/auth-sessions.ts";
import { AuditService } from "./audit/service.ts";
import { ProjectService } from "./services/projects.ts";
import { ApplicationService } from "./services/applications.ts";
import { LocalFileStorage } from "./storage/local-storage.ts";
import { parseLocalStorageConfig } from "./storage/config.ts";

const environment = parseServerEnvironment();
const authProvider = new LocalDevelopmentAuthProvider({
  email: environment.LOCAL_AUTH_EMAIL,
  password: environment.LOCAL_AUTH_PASSWORD,
  userId: environment.LOCAL_AUTH_USER_ID,
  tenantId: environment.LOCAL_AUTH_TENANT_ID,
  displayName: environment.LOCAL_AUTH_DISPLAY_NAME,
  role: environment.LOCAL_AUTH_ROLE,
});
const database = configureDatabaseRuntime();
const audit = new AuditService();
const sessions = new AuthSessionService(new PostgresAuthSessionStore(), environment.SESSION_TTL_SECONDS * 1000);
const authService = new AuthService(authProvider, sessions, new PersistedAuthIdentityRepository(), audit);
const projectService = new ProjectService();
const applicationService = new ApplicationService(new LocalFileStorage(parseLocalStorageConfig()));
const server = createApiServer({
  environment: environment.NODE_ENV,
  authService,
  expectedOrigin: environment.APP_BASE_URL,
  sessionTtlSeconds: environment.SESSION_TTL_SECONDS,
  databaseReady: () => database.isReady(),
  recruitment: { authService, projectService, applicationService, expectedOrigin: environment.APP_BASE_URL },
});

server.listen(environment.API_PORT, "127.0.0.1", () => {
  console.info(`Resume Mountain API listening at http://127.0.0.1:${environment.API_PORT}`);
});

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close((error) => {
      void database.close().then(() => {
        if (error) {
          console.error("API server shutdown failed.");
          process.exitCode = 1;
        }
      }).catch(() => {
        console.error("Database pool shutdown failed.");
        process.exitCode = 1;
      });
    });
  });
}
