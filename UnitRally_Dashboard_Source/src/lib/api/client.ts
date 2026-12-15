/**
 * Browser-side client for the FastAPI backend (langgraph_agent/), the only backend.
 *
 * Requests go to same-origin paths like `/api/v1/...`.
 *   - In development, the Vite dev server proxies them to FASTAPI_URL (see vite.config.ts).
 *   - P10-1: the login page (POST /api/v1/auth/login) sets the user's JWT here. It is kept in
 *     sessionStorage, so it lasts for this browser tab only; a 401 from any call logs the user
 *     out. No API key or secret ever goes into a VITE_ variable.
 */
// Neon is far from the dev machine; single calls take 1–4 s, so leave headroom.
const TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TOKEN_KEY = 'elarion.token';

function storedToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let authToken: string | null = storedToken();
let onUnauthorized: (() => void) | null = null;

export const getAuthToken = () => authToken;

/** Set after login, cleared on logout or when the backend answers 401. */
export function setAuthToken(token: string | null) {
  authToken = token;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: memory only */
  }
}

/** Called when a request gets 401 (no token, expired or revoked): the app shows the login page. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

async function request<T>(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new ApiError(path, null, `The backend took too long to answer (over ${timeoutMs / 1000} s).`);
    }
    throw new ApiError(path, null, 'Could not reach the backend. Is FastAPI running?');
  }

  if (res.status === 502 && res.headers.get('X-Proxy-Error') === 'backend-unreachable') {
    throw new ApiError(path, null, 'Could not reach the backend. Is FastAPI running?');
  }
  if (res.status === 401) {
    setAuthToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      // FastAPI's default body is { detail }, this backend's error handler sends { message }.
      const data = (await res.json()) as { detail?: unknown; message?: unknown };
      if (typeof data.detail === 'string') detail = data.detail;
      else if (typeof data.message === 'string') detail = data.message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(path, res.status, `Backend returned ${res.status}: ${detail}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>('GET', path);
export const apiPost = <T>(path: string, body?: unknown, timeoutMs?: number) => request<T>('POST', path, body, timeoutMs);
export const apiPatch = <T>(path: string, body?: unknown) => request<T>('PATCH', path, body);
export const apiPut = <T>(path: string, body?: unknown) => request<T>('PUT', path, body);
export const apiDelete = <T>(path: string) => request<T>('DELETE', path);

export type CurrentUser = {
  user_id: string;
  email: string;
  name: string | null;
  role: 'admin' | 'manager' | 'coordinator' | 'viewer' | 'service';
  active: boolean;
  auth_enabled: boolean;
};

/** POST /api/v1/auth/login (OAuth2 form). Returns the JWT; throws ApiError with the backend's reason. */
export async function apiLogin(email: string, password: string): Promise<string> {
  const path = '/api/v1/auth/login';
  let res: Response;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: email, password }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(path, null, 'Could not reach the backend. Is FastAPI running?');
  }
  if (res.status === 502 && res.headers.get('X-Proxy-Error') === 'backend-unreachable') {
    throw new ApiError(path, null, 'Could not reach the backend. Is FastAPI running?');
  }
  if (!res.ok) {
    let detail = res.status === 401 ? 'Incorrect email or password.' : res.statusText;
    try {
      const data = (await res.json()) as { detail?: unknown };
      if (typeof data.detail === 'string' && res.status !== 401) detail = data.detail;
    } catch {
      /* non-JSON */
    }
    throw new ApiError(path, res.status, detail);
  }
  return ((await res.json()) as { access_token: string }).access_token;
}

export const apiMe = () => request<CurrentUser>('GET', '/api/v1/auth/me');
export const apiLogout = () => request<void>('POST', '/api/v1/auth/logout');
export const apiChangePassword = (current_password: string, new_password: string) =>
  request<void>('POST', '/api/v1/auth/change-password', { current_password, new_password });
