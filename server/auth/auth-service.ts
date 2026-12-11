import type { AuthenticatedIdentity, AuthIdentityRepository, AuthProvider } from "./types.ts";
import { AuthSessionService, type CreatedAuthSession } from "./session-service.ts";
import type { AuditEventInput } from "../../shared/schemas/audit.ts";

export interface AuthAuditRecorder {
  record(event: AuditEventInput): Promise<void>;
}

export class AuthService {
  private readonly provider: AuthProvider;
  private readonly identities?: AuthIdentityRepository;
  private readonly audit?: AuthAuditRecorder;
  readonly sessions: AuthSessionService;

  constructor(
    provider: AuthProvider,
    sessions: AuthSessionService,
    identities?: AuthIdentityRepository,
    audit?: AuthAuditRecorder,
  ) {
    this.provider = provider;
    this.sessions = sessions;
    this.identities = identities;
    this.audit = audit;
  }

  async login(credentials: { email: string; password: string }): Promise<CreatedAuthSession | undefined> {
    const user = await this.provider.authenticate(credentials);
    if (!user) {
      await this.audit?.record({ eventType: "auth.login_failed", organizationId: null, actorType: "system", actorUserId: null, resourceType: "login_attempt", resourceId: null, metadata: { reason: "invalid_credentials" } });
      return undefined;
    }
    const persistedIdentity = this.identities ? await this.identities.resolveIdentity(user) : user;
    if (!persistedIdentity) {
      await this.audit?.record({ eventType: "auth.login_failed", organizationId: null, actorType: "system", actorUserId: null, resourceType: "login_attempt", resourceId: null, metadata: { reason: "identity_unavailable" } });
      return undefined;
    }
    return this.sessions.create(persistedIdentity);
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
