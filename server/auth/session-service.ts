import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AuthSession, AuthSessionStore } from "./types.ts";

function digestToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface CreatedAuthSession {
  token: string;
  session: AuthSession;
}

export class AuthSessionService {
  private readonly store: AuthSessionStore;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(
    store: AuthSessionStore,
    ttlMs = 8 * 60 * 60 * 1000,
    now: () => number = Date.now,
  ) {
    this.store = store;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  async create(user: AuthSession["user"]): Promise<CreatedAuthSession> {
    const token = randomBytes(32).toString("base64url");
    const createdAt = this.now();
    const session: AuthSession = {
      sessionId: randomUUID(),
      user,
      createdAt,
      expiresAt: createdAt + this.ttlMs,
    };
    await this.store.set(digestToken(token), session);
    return { token, session };
  }

  async find(token: string | undefined): Promise<AuthSession | undefined> {
    if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return undefined;
    const key = digestToken(token);
    const session = await this.store.get(key);
    if (!session) return undefined;
    if (session.expiresAt <= this.now()) {
      await this.store.delete(key);
      return undefined;
    }
    return session;
  }

  async revoke(token: string | undefined): Promise<void> {
    if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return;
    await this.store.delete(digestToken(token));
  }
}
