import type { AuthConfigInfo, AuthResponse, AuthUser, CodePurpose } from "@ves/shared";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { serverUrl } from "../net/server";

/**
 * The signed-in account, shared by the game and /admin (same origin, one token).
 * Kept in localStorage `ves.auth`; `refreshMe()` re-reads the role from the server.
 */

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  /** Shown on the login screen after a forced logout ("signed in somewhere else", expired…). */
  notice: string | null;
}

export const useAuthStore = create<AuthState>()(
  persist(() => ({ token: null, user: null, notice: null }) as AuthState, {
    name: "ves.auth",
    partialize: (s) => ({ token: s.token, user: s.user }) as AuthState,
  }),
);

export class AuthError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(serverUrl(`/api/auth${path}`), { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new AuthError("Can't reach the server. Check your connection", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new AuthError(data?.error ?? `Something went wrong (HTTP ${res.status})`, res.status);
  return data as T;
}

const signedIn = (r: AuthResponse) => useAuthStore.setState({ token: r.token, user: r.user, notice: null });

export const getAuthConfig = () => call<AuthConfigInfo>("/config");
export const sendCode = (email: string, purpose: CodePurpose) => call<{ ok: true; resendInMs: number }>("/code", { email, purpose });
export const signUp = async (email: string, code: string, password: string, confirm: string) =>
  signedIn(await call<AuthResponse>("/signup", { email, code, password, confirm }));
export const logIn = async (email: string, password: string) => signedIn(await call<AuthResponse>("/login", { email, password }));
export const resetPassword = async (email: string, code: string, password: string, confirm: string) =>
  signedIn(await call<AuthResponse>("/reset", { email, code, password, confirm }));

export function logOut(notice: string | null = null) {
  useAuthStore.setState({ token: null, user: null, notice });
}

/** Re-reads the account (role may have changed); logs out when the token is no longer valid. */
export async function refreshMe(): Promise<void> {
  const { token } = useAuthStore.getState();
  if (!token) return;
  try {
    const user = await call<AuthUser>("/me", undefined, token);
    useAuthStore.setState({ user });
  } catch (err) {
    if (err instanceof AuthError && err.status === 401) logOut("Please log in again");
  }
}

export const getAuthToken = () => useAuthStore.getState().token;
