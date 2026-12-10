import { createHash, timingSafeEqual } from "node:crypto";
import type { AuthUser } from "../../shared/schemas/auth.ts";
import type { AuthProvider } from "./types.ts";

export interface LocalAuthIdentity {
  email: string;
  password: string;
  userId: string;
  tenantId: string;
  displayName: string;
  role: AuthUser["role"];
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export class LocalDevelopmentAuthProvider implements AuthProvider {
  private readonly configuredPasswordDigest: Buffer;
  private readonly identity: LocalAuthIdentity;

  constructor(identity: LocalAuthIdentity) {
    this.identity = identity;
    this.configuredPasswordDigest = digest(identity.password);
  }

  async authenticate(credentials: { email: string; password: string }): Promise<AuthUser | undefined> {
    const suppliedDigest = digest(credentials.password);
    const passwordMatches = timingSafeEqual(this.configuredPasswordDigest, suppliedDigest);
    const emailMatches = credentials.email.trim().toLowerCase() === this.identity.email.toLowerCase();
    if (!passwordMatches || !emailMatches) return undefined;

    return {
      userId: this.identity.userId,
      tenantId: this.identity.tenantId,
      email: this.identity.email.toLowerCase(),
      displayName: this.identity.displayName,
      role: this.identity.role,
    };
  }
}
