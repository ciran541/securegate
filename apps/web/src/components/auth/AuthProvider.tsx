"use client";

/**
 * Who is logged in, for the whole web app.
 *
 * On first load there is no access token in memory (it never survives a reload), so we ask
 * the API for a new one using the HttpOnly refresh cookie. While that runs, status is
 * "loading". Afterwards it is "authenticated" (with the user) or "anonymous".
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthTokensResponse, AuthUser } from "@securegate/shared";
import { api, refreshSession, setSessionLostHandler, tokenStore } from "@/lib/api/client";

type AuthState =
  | { status: "loading"; user: null }
  | { status: "authenticated"; user: AuthUser }
  | { status: "anonymous"; user: null };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null });
  const router = useRouter();
  const queryClient = useQueryClient();

  const becomeAnonymous = useCallback(() => {
    tokenStore.set(null);
    queryClient.clear(); // never show one user's cached data to the next
    setState({ status: "anonymous", user: null });
  }, [queryClient]);

  // Restore the session after a page load.
  useEffect(() => {
    let cancelled = false;
    refreshSession().then((session) => {
      if (cancelled) return;
      setState(session ? { status: "authenticated", user: session.user } : { status: "anonymous", user: null });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // If an API call proves the session is gone, go back to the login page.
  useEffect(() => {
    setSessionLostHandler(() => {
      becomeAnonymous();
      router.replace("/login");
    });
    return () => setSessionLostHandler(null);
  }, [becomeAnonymous, router]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ data: AuthTokensResponse }>("/auth/login", { email, password, client: "web" });
    tokenStore.set(res.data.accessToken);
    setState({ status: "authenticated", user: res.data.user });
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      // Even if the API is unreachable, forget everything locally.
      becomeAnonymous();
      router.replace("/login");
    }
  }, [becomeAnonymous, router]);

  const value = useMemo(() => ({ state, login, logout }), [state, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth() must be used inside <AuthProvider>");
  return ctx;
}

/** The logged-in user. Only call this inside the (app) area, which renders after login. */
export function useCurrentUser(): AuthUser {
  const { state } = useAuth();
  if (state.status !== "authenticated") throw new Error("useCurrentUser() called without a logged-in user");
  return state.user;
}
