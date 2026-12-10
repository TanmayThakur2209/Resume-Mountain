import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AuthenticatedIdentity } from "../../../shared/schemas/auth.ts";
import { ApiClientError } from "@/lib/api/client";
import { authApi } from "@/lib/api/auth";

type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

interface AuthContextValue {
  status: AuthStatus;
  identity: AuthenticatedIdentity | null;
  error: string | null;
  refresh: (signal?: AbortSignal) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [identity, setIdentity] = useState<AuthenticatedIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setStatus("loading");
    setError(null);
    try {
      const nextIdentity = await authApi.me(signal);
      setIdentity(nextIdentity);
      setStatus("authenticated");
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setIdentity(null);
      if (cause instanceof ApiClientError && cause.status === 401) {
        setStatus("unauthenticated");
        return;
      }
      setStatus("error");
      setError("The authentication service could not be reached. Check that the local API is running.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    try {
      const nextIdentity = await authApi.login({ email, password });
      setIdentity(nextIdentity);
      setStatus("authenticated");
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 401) {
        throw new Error("Email or password is incorrect.");
      }
      throw new Error(cause instanceof Error ? cause.message : "Sign in failed. Try again.");
    }
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    try {
      await authApi.logout();
      setIdentity(null);
      setStatus("unauthenticated");
    } catch {
      setError("Sign out could not be confirmed. Check your connection and try again.");
      throw new Error("Sign out failed.");
    }
  }, []);

  const value = useMemo(() => ({ status, identity, error, refresh, login, logout }), [status, identity, error, refresh, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
