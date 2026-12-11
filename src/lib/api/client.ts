import { errorResponseSchema } from "../../../shared/schemas/api.ts";

type Fetcher = typeof fetch;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    status: number,
    code: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetcher?: Fetcher;
}

const viteEnvironment = (import.meta as ImportMeta & { env?: ImportMetaEnv }).env;

export function createApiClient({
  baseUrl = viteEnvironment?.VITE_API_BASE_URL ?? "",
  timeoutMs = 10_000,
  fetcher = fetch,
}: ApiClientOptions = {}) {
  async function request<TData>(path: string, init: RequestInit, signalInput?: AbortSignal): Promise<TData> {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = signalInput ? AbortSignal.any([signalInput, timeoutSignal]) : timeoutSignal;
    let response: Response;

    try {
      response = await fetcher(`${baseUrl}${path}`, {
        ...init,
        credentials: "include",
        headers: { accept: "application/json", ...init.headers },
        signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new ApiClientError("The request timed out.", 0, "request_timeout");
      }
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiClientError("The API could not be reached.", 0, "network_error");
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ApiClientError("The API returned an invalid JSON response.", response.status, "invalid_response");
    }

    if (!response.ok) {
      const parsedError = errorResponseSchema.safeParse(payload);
      if (parsedError.success) {
        throw new ApiClientError(parsedError.data.error.message, response.status, parsedError.data.error.code, parsedError.data.error.details);
      }
      throw new ApiClientError("The API request failed.", response.status, "http_error");
    }

    if (!payload || typeof payload !== "object" || !("ok" in payload) || payload.ok !== true || !("data" in payload)) {
      throw new ApiClientError("The API returned an unexpected response.", response.status, "invalid_response");
    }

    return payload.data as TData;
  }

  function get<TData>(path: string, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, { method: "GET" }, options.signal);
  }

  function post<TData, TBody = unknown>(path: string, body: TBody, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }, options.signal);
  }

  function patch<TData, TBody = unknown>(path: string, body: TBody, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, options.signal);
  }

  function put<TData, TBody = unknown>(path: string, body: TBody, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, options.signal);
  }

  function remove<TData>(path: string, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, { method: "DELETE" }, options.signal);
  }

  function postWithProgress<TData, TBody = unknown>(path: string, body: TBody, onProgress: (percent: number) => void, options: { signal?: AbortSignal } = {}): Promise<TData> {
    let cleanup = () => {};
    return new Promise<TData>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${baseUrl}${path}`);
      xhr.withCredentials = true;
      xhr.timeout = timeoutMs;
      xhr.setRequestHeader("accept", "application/json");
      xhr.setRequestHeader("content-type", "application/json");
      const abort = () => xhr.abort();
      options.signal?.addEventListener("abort", abort, { once: true });
      cleanup = () => options.signal?.removeEventListener("abort", abort);
      xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
      xhr.onerror = () => reject(new ApiClientError("The API could not be reached.", 0, "network_error"));
      xhr.ontimeout = () => reject(new ApiClientError("The request timed out.", 0, "request_timeout"));
      xhr.onabort = () => reject(new DOMException("The request was aborted.", "AbortError"));
      xhr.onload = () => {
        let payload: unknown;
        try { payload = JSON.parse(xhr.responseText); } catch { reject(new ApiClientError("The API returned an invalid JSON response.", xhr.status, "invalid_response")); return; }
        if (xhr.status < 200 || xhr.status >= 300) {
          const parsed = errorResponseSchema.safeParse(payload);
          reject(parsed.success ? new ApiClientError(parsed.data.error.message, xhr.status, parsed.data.error.code, parsed.data.error.details) : new ApiClientError("The API request failed.", xhr.status, "http_error"));
          return;
        }
        if (!payload || typeof payload !== "object" || !("ok" in payload) || payload.ok !== true || !("data" in payload)) { reject(new ApiClientError("The API returned an unexpected response.", xhr.status, "invalid_response")); return; }
        resolve(payload.data as TData);
      };
      xhr.send(JSON.stringify(body));
    }).finally(() => cleanup());
  }

  return { get, post, put, patch, delete: remove, postWithProgress };
}

export const apiClient = createApiClient();
