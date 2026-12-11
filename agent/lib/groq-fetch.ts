export interface GroqFetchOptions {
  /** Minimum spacing between requests across this Eve process. */
  minIntervalMs?: number;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
}

function abortableSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException("The request was aborted.", "AbortError"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason ?? new DOMException("The request was aborted.", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

/**
 * Groq's 429 retry policy is supplied by the AI SDK used within Eve (two bounded
 * retries by default). This transport serializes calls across chat, extraction,
 * and evaluation and spaces request starts to avoid avoidable RPM bursts.
 */
export function createGroqThrottledFetch(options: GroqFetchOptions = {}): typeof globalThis.fetch {
  const minIntervalMs = Math.max(0, options.minIntervalMs ?? 2_500);
  const fetchRequest = options.fetch ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? abortableSleep;
  let queue: Promise<void> = Promise.resolve();
  let nextAllowedAt = 0;

  return async (input, init) => {
    const previous = queue;
    let release!: () => void;
    queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const waitMs = Math.max(0, nextAllowedAt - now());
      if (waitMs > 0) await sleep(waitMs, signal);
      if (signal?.aborted) throw signal.reason ?? new DOMException("The request was aborted.", "AbortError");
      nextAllowedAt = now() + minIntervalMs;
      return await fetchRequest(input, init);
    } finally {
      release();
    }
  };
}

export const groqThrottledFetch = createGroqThrottledFetch();
