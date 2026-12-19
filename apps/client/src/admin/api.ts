/** Small fetch wrapper for /api/admin (Bearer account token, JSON, readable error messages). */
import { getAuthToken, logOut } from "../auth/authStore";
import { serverUrl } from "../net/server";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details: string[] = [],
  ) {
    super(message);
  }
}

let onUnauthorized: () => void = () => logOut("Please log in again");
export const setUnauthorizedHandler = (fn: () => void) => void (onUnauthorized = fn);

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getAuthToken();
  if (token) headers.set("authorization", `Bearer ${token}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(serverUrl(`/api/admin${path}`), { ...init, headers, body });
  } catch {
    throw new ApiError("Can't reach the server", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    throw new ApiError(data?.error ?? `HTTP ${res.status}`, res.status, Array.isArray(data?.details) ? data.details : []);
  }
  return data as T;
}
