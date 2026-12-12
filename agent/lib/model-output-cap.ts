type ModelCallOptions = { maxOutputTokens?: number; [key: string]: unknown };
type ModelCall = (options: ModelCallOptions) => unknown;

/** Keep direct provider requests within the bounded local provider token budget. */
export function withModelOutputTokenCap<T extends object>(model: T, cap: number): T {
  if (!Number.isInteger(cap) || cap < 1) throw new Error("Model output token cap must be a positive integer.");
  const methods = model as unknown as { doGenerate: ModelCall; doStream: ModelCall };
  const capped = Object.create(model) as T;
  Object.defineProperties(capped, {
    doGenerate: { value: (options: ModelCallOptions) => methods.doGenerate.call(model, { ...options, maxOutputTokens: Math.min(options.maxOutputTokens ?? cap, cap) }) },
    doStream: { value: (options: ModelCallOptions) => methods.doStream.call(model, { ...options, maxOutputTokens: Math.min(options.maxOutputTokens ?? cap, cap) }) },
  });
  return capped;
}