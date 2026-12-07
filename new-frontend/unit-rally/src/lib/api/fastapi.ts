import "server-only";

/**
 * Server-side client for the FastAPI backend (single source of truth).
 *
 * FASTAPI_URL      Base URL of the backend, default http://127.0.0.1:8080
 * FASTAPI_API_KEY  Optional. Sent as X-API-Key when the backend has
 *                  ENABLE_API_AUTH=true. Temporary until Phase B (JWT login).
 */
const DEFAULT_BASE_URL = "http://127.0.0.1:8080";
const TIMEOUT_MS = 10_000;

export class FastApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = "FastApiError";
  }
}

function baseUrl() {
  return (process.env.FASTAPI_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export async function fastapiGet<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const apiKey = process.env.FASTAPI_API_KEY;
  if (apiKey) headers["X-API-Key"] = apiKey;

  let response: Response;
  try {
    response = await fetch(baseUrl() + path, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new FastApiError(
      path,
      null,
      `Could not reach the backend at ${baseUrl()}. Is FastAPI running?`,
    );
  }
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* non-JSON error body */
    }
    throw new FastApiError(
      path,
      response.status,
      `Backend returned ${response.status}: ${detail}`,
    );
  }
  return (await response.json()) as T;
}
