import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";
import { createGroq } from "@ai-sdk/groq";
import { GROQ_CONTEXT_WINDOW_TOKENS, resolveAIModelConfig } from "./lib/ai-config.ts";
import { groqThrottledFetch } from "./lib/groq-fetch.ts";
import { withModelOutputTokenCap } from "./lib/model-output-cap.ts";

const aiConfig = resolveAIModelConfig();

export default defineAgent({
  defaultTools: false,
  model: defineDynamic(() => {
    if (aiConfig.provider === "gateway") {
      return { model: aiConfig.model, reasoning: "high" };
    }

    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error("GROQ_API_KEY is required when AI_PROVIDER=groq.");
    const groq = createGroq({ apiKey, fetch: groqThrottledFetch });
    return {
      model: withModelOutputTokenCap(groq(aiConfig.model), 2_048),
      modelContextWindowTokens: GROQ_CONTEXT_WINDOW_TOKENS,
      reasoning: "high",
    };
  }),
  tool: false,
});
