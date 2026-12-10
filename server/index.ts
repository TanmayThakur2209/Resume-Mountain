import { createApiServer } from "./app.ts";
import { parseServerEnvironment } from "./lib/env.ts";
import { AuthService } from "./auth/auth-service.ts";
import { LocalDevelopmentAuthProvider } from "./auth/local-auth-provider.ts";
import { AuthSessionService } from "./auth/session-service.ts";
import { InMemoryAuthSessionStore } from "./auth/session-store.ts";

const environment = parseServerEnvironment();
const authProvider = new LocalDevelopmentAuthProvider({
  email: environment.LOCAL_AUTH_EMAIL,
  password: environment.LOCAL_AUTH_PASSWORD,
  userId: environment.LOCAL_AUTH_USER_ID,
  tenantId: environment.LOCAL_AUTH_TENANT_ID,
  displayName: environment.LOCAL_AUTH_DISPLAY_NAME,
  role: environment.LOCAL_AUTH_ROLE,
});
const sessions = new AuthSessionService(
  new InMemoryAuthSessionStore(),
  environment.SESSION_TTL_SECONDS * 1000,
);
const authService = new AuthService(authProvider, sessions);
const server = createApiServer({
  environment: environment.NODE_ENV,
  authService,
  expectedOrigin: environment.APP_BASE_URL,
  sessionTtlSeconds: environment.SESSION_TTL_SECONDS,
});

server.listen(environment.API_PORT, "127.0.0.1", () => {
  console.info(`Resume Mountain API listening at http://127.0.0.1:${environment.API_PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
