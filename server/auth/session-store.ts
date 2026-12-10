import type { AuthSession, AuthSessionStore } from "./types.ts";

/** Process-local store for local development only. Replace with a shared persistent store before production. */
export class InMemoryAuthSessionStore implements AuthSessionStore {
  private readonly sessions = new Map<string, AuthSession>();

  async get(tokenDigest: string): Promise<AuthSession | undefined> {
    return this.sessions.get(tokenDigest);
  }

  async set(tokenDigest: string, session: AuthSession): Promise<void> {
    this.sessions.set(tokenDigest, session);
  }

  async delete(tokenDigest: string): Promise<void> {
    this.sessions.delete(tokenDigest);
  }
}
