import type { AuthenticatedIdentity, AuthProvider } from "./types.ts";
import { AuthSessionService, type CreatedAuthSession } from "./session-service.ts";

export class AuthService {
  private readonly provider: AuthProvider;
  readonly sessions: AuthSessionService;

  constructor(
    provider: AuthProvider,
    sessions: AuthSessionService,
  ) {
    this.provider = provider;
    this.sessions = sessions;
  }

  async login(credentials: { email: string; password: string }): Promise<CreatedAuthSession | undefined> {
    const user = await this.provider.authenticate(credentials);
    if (!user) return undefined;
    return this.sessions.create(user);
  }

  async currentIdentity(token: string | undefined): Promise<AuthenticatedIdentity | undefined> {
    const session = await this.sessions.find(token);
    if (!session) return undefined;
    return { ...session.user, sessionId: session.sessionId };
  }

  async logout(token: string | undefined): Promise<void> {
    await this.sessions.revoke(token);
  }
}
