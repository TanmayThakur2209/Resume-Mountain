export type AIProvider = "gateway" | "groq";

export const DEFAULT_GATEWAY_MODEL = "openai/gpt-6-luna-fast";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const GROQ_CONTEXT_WINDOW_TOKENS = 131_072;

export interface AIModelConfig {
  provider: AIProvider;
  model: string;
  modelId: string;
}

export interface AIModelEnvironment {
  AI_PROVIDER?: string;
  AI_MODEL?: string;
}

export function resolveAIModelConfig(environment: AIModelEnvironment = process.env): AIModelConfig {
  const providerValue = (environment.AI_PROVIDER ?? "gateway").trim().toLowerCase();
  if (providerValue !== "gateway" && providerValue !== "groq") {
    throw new Error("AI_PROVIDER must be either gateway or groq.");
  }
  const provider: AIProvider = providerValue;
  const model = (environment.AI_MODEL?.trim() || (provider === "groq" ? DEFAULT_GROQ_MODEL : DEFAULT_GATEWAY_MODEL));
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,119}$/.test(model)) {
    throw new Error("AI_MODEL must be a valid provider model identifier.");
  }
  return { provider, model, modelId: provider === "gateway" ? model : `groq/${model}` };
}
