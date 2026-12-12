import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAIModelConfig } from "../../agent/lib/ai-config.ts";
import { createGroqThrottledFetch } from "../../agent/lib/groq-fetch.ts";
import { withModelOutputTokenCap } from "../../agent/lib/model-output-cap.ts";

test("provider selection defaults to the preserved Gateway model and identifies Groq runs", () => {
  assert.deepEqual(resolveAIModelConfig({}), { provider: "gateway", model: "openai/gpt-6-luna-fast", modelId: "openai/gpt-6-luna-fast" });
  assert.deepEqual(resolveAIModelConfig({ AI_PROVIDER: "groq" }), { provider: "groq", model: "openai/gpt-oss-120b", modelId: "groq/openai/gpt-oss-120b" });
  assert.deepEqual(resolveAIModelConfig({ AI_PROVIDER: "groq", AI_MODEL: "custom/model" }), { provider: "groq", model: "custom/model", modelId: "groq/custom/model" });
  assert.throws(() => resolveAIModelConfig({ AI_PROVIDER: "unknown" }), /AI_PROVIDER/);
  assert.throws(() => resolveAIModelConfig({ AI_MODEL: "contains spaces" }), /AI_MODEL/);
});

test("Groq transport spaces concurrent Eve model calls and serializes request starts", async () => {
  let time = 0;
  let active = 0;
  let maxActive = 0;
  const starts: number[] = [];
  const transport = createGroqThrottledFetch({
    minIntervalMs: 2_500,
    now: () => time,
    sleep: async (milliseconds) => { time += milliseconds; },
    fetch: async () => {
      starts.push(time);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      active -= 1;
      return new Response("ok");
    },
  });

  const responses = await Promise.all([transport("https://api.groq.test/a"), transport("https://api.groq.test/b"), transport("https://api.groq.test/c")]);
  assert.deepEqual(responses.map((response) => response.status), [200, 200, 200]);
  assert.deepEqual(starts, [0, 2_500, 5_000]);
  assert.equal(maxActive, 1);
});

test("Groq transport honors abort while a throttled request is waiting", async () => {
  const controller = new AbortController();
  const transport = createGroqThrottledFetch({
    minIntervalMs: 100,
    now: () => 0,
    fetch: async () => new Response("ok"),
    sleep: async (_milliseconds, signal) => {
      controller.abort(new DOMException("aborted", "AbortError"));
      if (signal?.aborted) throw signal.reason;
    },
  });
  await transport("https://api.groq.test/first");
  const waiting = transport("https://api.groq.test/second", { signal: controller.signal });
  await assert.rejects(waiting, /aborted/);
});

test("Groq model adapter caps Eve generation budgets without changing smaller per-call limits", async () => {
  const seen: number[] = [];
  const model: { provider: string; doGenerate(options: { maxOutputTokens?: number }): Promise<object>; doStream(options: { maxOutputTokens?: number }): Promise<object> } = {
    provider: "groq",
    async doGenerate(options) { seen.push(options.maxOutputTokens ?? 0); return {}; },
    async doStream(options) { seen.push(options.maxOutputTokens ?? 0); return {}; },
  };
  const capped = withModelOutputTokenCap(model, 2_048);
  await capped.doGenerate({ maxOutputTokens: 32_768 });
  await capped.doStream({ maxOutputTokens: 1_024 });
  assert.deepEqual(seen, [2_048, 1_024]);
  assert.equal(capped.provider, "groq");
  assert.throws(() => withModelOutputTokenCap(model, 0), /positive integer/);
});
