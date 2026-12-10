import type { AuthenticatedIdentity } from "../../../shared/schemas/auth.ts";
import { apiClient } from "./client";

export const authApi = {
  me: (signal?: AbortSignal) => apiClient.get<AuthenticatedIdentity>("/api/auth/me", { signal }),
  login: (credentials: { email: string; password: string }, signal?: AbortSignal) =>
    apiClient.post<AuthenticatedIdentity, typeof credentials>("/api/auth/login", credentials, { signal }),
  logout: (signal?: AbortSignal) => apiClient.post<{ loggedOut: boolean }, Record<string, never>>("/api/auth/logout", {}, { signal }),
};
