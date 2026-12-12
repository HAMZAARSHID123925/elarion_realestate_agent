/**
 * Browser-side client for the FastAPI backend (langgraph_agent/), the only backend.
 *
 * Requests go to same-origin paths like `/api/v1/...`.
 *   - In development, the Vite dev server proxies them to FASTAPI_URL (see vite.config.ts).
 *     The proxy can add an X-API-Key header from FASTAPI_API_KEY. That runs in Node,
 *     on your machine, and never reaches the browser bundle.
 *   - Before anything is deployed, a JWT login page (POST /api/v1/auth/login) will set the
 *     user's token here with setAuthToken(). No API key or secret ever goes into a VITE_ variable.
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

let authToken: string | null = null;

/** Set by the (upcoming) JWT login flow. Kept in memory only. */
export function setAuthToken(token: string | null) {
  authToken = token;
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
