export class ApiError extends Error {
  status: number
  /** The full error body, e.g. {error, annotation_id} for a 409 on starting a prompt twice. */
  data: Record<string, unknown>
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.data = data
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} }
  if (method !== "GET") {
    // The API only accepts JSON for writes (CSRF protection), so always send a JSON body.
    init.headers = { "Content-Type": "application/json" }
    init.body = JSON.stringify(body ?? {})
  }
  let res: Response
  try {
    res = await fetch(`/api${path}`, init)
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?", 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const body = data as Record<string, unknown>
    throw new ApiError(String(body.error || `Request failed (${res.status})`), res.status, body)
  }
  return data as T
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T>(path: string, body?: unknown) => request<T>("DELETE", path, body),
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Something went wrong."
}

export function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "" && v !== false) q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ""
}
