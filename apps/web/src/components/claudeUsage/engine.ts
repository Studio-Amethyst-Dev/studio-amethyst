import type { StudioTokenBackend } from "@t3tools/contracts/studio";
import type { UsageBucket } from "@t3tools/contracts/usage";

import { type Complexity, expectedOutputTokens, type Throughput } from "./estimate";

export type Effort = "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/** Thinking tokens a reply of average difficulty spends at each level. */
const REASONING: Record<Effort, number> = {
  off: 0,
  minimal: 300,
  low: 1_200,
  medium: 4_000,
  high: 10_000,
  xhigh: 18_000,
  max: 28_000,
};
const DIFFICULTY: Record<Complexity, number> = { simple: 0.25, search: 0.6, code: 1 };

/** The level chosen in the composer, or what the model does when none is. */
export function effortOf(
  options: ReadonlyArray<{ readonly id: string; readonly value: unknown }> | undefined,
  backend: StudioTokenBackend,
): Effort {
  const value = options?.find((option) => /effort|reasoning|thinking/i.test(option.id))?.value;
  if (value === false) return "off";
  const name = String(value).toLowerCase();
  if (name === "none" || name === "off") return "off";
  if (name === "ultra" || name === "ultrathink") return "max";
  if (Object.hasOwn(REASONING, name)) return name as Effort;
  // Ollama and unknown models are not assumed to think.
  return backend === "ollama" || backend === "other" || backend === "openrouter" ? "off" : "medium";
}

export const reasoningTokens = (effort: Effort, complexity: Complexity) =>
  Math.round(REASONING[effort] * DIFFICULTY[complexity]);

/** What the system prompt and tools of a new session weigh before the first word. */
export const SESSION_OVERHEAD: Record<StudioTokenBackend, number> = {
  claude: 18_000,
  openai: 10_000,
  gemini: 9_000,
  openrouter: 14_000,
  ollama: 14_000,
  other: 8_000,
};

/** Where the backend cannot be asked, such as an older environment. */
export function backendForDriver(driver: string): StudioTokenBackend {
  if (driver === "claudeAgent") return "claude";
  if (driver === "codex") return "openai";
  if (driver === "antigravity") return "gemini";
  return "other";
}

/** How much faster a model spends a subscription's allowance than the cheapest of its family. */
export function modelWeight(backend: StudioTokenBackend, model: string): number {
  if (backend !== "claude") return 1;
  if (/haiku/i.test(model)) return 1;
  return /opus|fable/i.test(model) ? 12 : 3;
}

/** What is written, thinking included, weighs about four times what is read. */
export const sessionUnits = (input: {
  readonly input: number;
  readonly generated: number;
  readonly weight: number;
}) => (input.input + 4 * input.generated) * input.weight;

/** The same units for what T3 Code recorded in a window. */
export function recordedUnits(
  buckets: ReadonlyArray<Pick<UsageBucket, "model" | "totals">>,
  backend: StudioTokenBackend,
): number {
  return buckets.reduce(
    (sum, { model, totals }) =>
      sum +
      sessionUnits({
        input:
          totals.uncachedInputTokens + totals.cacheCreationTokens + totals.cachedInputTokens / 10,
        generated: totals.outputTokens,
        weight: modelWeight(backend, model),
      }),
    0,
  );
}

export interface Prediction {
  readonly reasoning: number;
  /** Null until a reply of this model was measured. */
  readonly output: number | null;
  readonly seconds: number | null;
}

/** Tokens a reply should generate, and how long reading, thinking and writing should take. */
export function predictTurn(input: {
  readonly backend: StudioTokenBackend;
  readonly effort: Effort;
  readonly complexity: Complexity;
  readonly measured: Throughput | undefined;
  /** Thinking tokens past replies of this model at this level reported. */
  readonly measuredReasoning?: number | undefined;
  readonly inputTokens: number;
}): Prediction {
  const reasoning =
    input.effort === "off"
      ? 0
      : (input.measuredReasoning ?? reasoningTokens(input.effort, input.complexity));
  const output = expectedOutputTokens(input);
  const speed = input.measured?.tokensPerSecond ?? 0;
  if (output === null || speed <= 0) return { reasoning, output, seconds: null };
  const local = input.backend === "ollama";
  // A local model reads its prompt far slower, and starts sooner.
  const prefill = (local ? 0.5 : 1.5) + input.inputTokens / (local ? 600 : 40_000);
  return {
    reasoning,
    output,
    seconds: Math.max(1, Math.round(prefill + (reasoning + output) / speed)),
  };
}
