import { errorResponseSchema } from "../../../shared/schemas/api.ts";

type Fetcher = typeof fetch;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(
    message: string,
    status: number,
    code: string,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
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
        throw new ApiClientError(parsedError.data.error.message, response.status, parsedError.data.error.code);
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

  function post<TData, TBody>(path: string, body: TBody, options: { signal?: AbortSignal } = {}): Promise<TData> {
    return request<TData>(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }, options.signal);
  }

  return { get, post };
}

export const apiClient = createApiClient();
