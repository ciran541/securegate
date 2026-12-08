/**
 * The ONE place the web app talks to the API.
 *
 * - The access token lives in this module's memory only (never localStorage), so a page reload
 *   forgets it. The AuthProvider then gets a new one with the HttpOnly refresh cookie.
 * - When a request answers 401 TOKEN_EXPIRED, we refresh once and retry the request.
 * - "Single flight": if five queries expire at the same moment, they share ONE refresh call.
 *   Five parallel refreshes would trip the API's reuse detection and end the session.
 */
import type { ApiErrorBody, AuthTokensResponse, ErrorCode, PageMeta } from "@securegate/shared";

export const API_BASE = "/api/v1";

let accessToken: string | null = null;
let refreshInFlight: Promise<AuthTokensResponse | null> | null = null;
let onSessionLost: (() => void) | null = null;

export const tokenStore = {
  get: () => accessToken,
  set: (token: string | null) => {
    accessToken = token;
  },
};

/** The AuthProvider registers what to do when the session cannot be recovered. */
export function setSessionLostHandler(handler: (() => void) | null): void {
  onSessionLost = handler;
}

/** A failed API call, with the API's error code (branch on `code`, never on `message`). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | "NETWORK_ERROR";
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(status: number, body: ApiErrorBody["error"] | undefined, fallback: string) {
    super(body?.message ?? fallback);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? (status === 0 ? "NETWORK_ERROR" : "INTERNAL_ERROR");
    this.details = body?.details;
    this.requestId = body?.requestId;
  }
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function errorBody(json: unknown): ApiErrorBody["error"] | undefined {
  return typeof json === "object" && json !== null && "error" in json
    ? (json as ApiErrorBody).error
    : undefined;
}

/**
 * Uses the refresh cookie to get a new access token. Concurrent callers share one request.
 * Resolves to null when there is no valid session (not an error: the user is just logged out).
 */
export function refreshSession(): Promise<AuthTokensResponse | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (!res.ok) {
          accessToken = null;
          return null;
        }
        const json = (await readJson(res)) as { data: AuthTokensResponse };
        accessToken = json.data.accessToken;
        return json.data;
      } catch {
        // Network error: keep whatever token we had; the caller decides what to show.
        return null;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

type QueryValue = string | number | boolean | undefined | null;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ""}`;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  try {
    return await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, undefined, "Cannot reach the server. Check your connection and try again.");
  }
}

/** Calls the API and returns the parsed JSON body (`{ data, meta? }`), or throws ApiError. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  // Only an authenticated request can "lose" a session; a wrong password on /auth/login is just a 401.
  const wasAuthenticated = accessToken !== null;
  let res = await send(path, options);

  if (res.status === 401) {
    const body = errorBody(await readJson(res.clone()));
    if (body?.code === "TOKEN_EXPIRED") {
      const refreshed = await refreshSession();
      if (refreshed) {
        res = await send(path, options);
      }
    }
    if (res.status === 401 && wasAuthenticated) {
      // Still unauthorised after a refresh attempt: the session is gone (logged out elsewhere,
      // deactivated, token reused...). Let the AuthProvider send the user to /login.
      onSessionLost?.();
    }
  }

  if (res.status === 204) return undefined as T;
  const json = await readJson(res);
  if (!res.ok) {
    const body = errorBody(json);
    // A 5xx WITHOUT our { error } body did not come from the API: something in between
    // (the Next.js dev proxy, later Nginx) could not reach it, e.g. the API is not running.
    if (!body && res.status >= 500) {
      throw new ApiError(res.status, undefined, "The SecureGate API is not responding. Please try again in a moment.");
    }
    throw new ApiError(res.status, body, `Request failed (${res.status})`);
  }
  return json as T;
}

export const api = {
  get: <T>(path: string, query?: RequestOptions["query"], signal?: AbortSignal) =>
    apiRequest<T>(path, { query, signal }),
  post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "POST", body: body ?? {} }),
  patch: <T>(path: string, body: unknown) => apiRequest<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body: unknown) => apiRequest<T>(path, { method: "PUT", body }),
};

export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}
export interface One<T> {
  data: T;
}
