/** About four characters a token for code and Latin text; other scripts run near one. */
export function textTokens(text: string): number {
  const ascii = text.replace(/[^ -~\s]/g, "").length;
  const accented = (text.match(/[ -ɏ]/g) ?? []).length;
  return Math.ceil((ascii + accented) / 3.8 + (text.length - ascii - accented));
}

/** What a picture costs at its size, capped at the size providers scale it down to. */
export const imageTokens = (width: number, height: number) =>
  Math.min(1_600, Math.ceil((width * height) / 750));

export type Complexity = "code" | "search" | "simple";

export function complexityOf(prompt: string): Complexity {
  if (
    /```|\b(code|implement|fix|refactor|bug|build|test|corrige|implémente|ajoute|modifie|crée)\w*/i.test(
      prompt,
    )
  ) {
    return "code";
  }
  if (/\b(find|search|where|explain|review|cherche|trouve|où|explique|analyse)\w*/i.test(prompt)) {
    return "search";
  }
  return "simple";
}

/** A model's past replies: how much it writes, and how fast, tools included. */
export interface Throughput {
  readonly tokensPerSecond: number;
  readonly outputTokens: number;
}

const COMPLEXITY: Record<Complexity, number> = { simple: 0.4, search: 0.8, code: 1.4 };
const EFFORT: Readonly<Record<string, number>> = {
  none: 0.5,
  minimal: 0.6,
  low: 0.7,
  medium: 1,
  high: 1.5,
  xhigh: 2.2,
  max: 3,
};

/** Null until a reply of this model was measured. */
export function estimateSeconds(input: {
  readonly measured: Throughput | undefined;
  readonly complexity: Complexity;
  readonly effort: string | undefined;
  readonly inputTokens: number;
}): number | null {
  const { measured } = input;
  if (!measured || measured.tokensPerSecond <= 0) return null;
  const output =
    measured.outputTokens * COMPLEXITY[input.complexity] * (EFFORT[input.effort ?? ""] ?? 1);
  // Reading the request costs a little too: about a second every fifty thousand tokens.
  return Math.max(1, Math.round(output / measured.tokensPerSecond + input.inputTokens / 50_000));
}
