import { describe, expect, it } from "vite-plus/test";

import { complexityOf, estimateSeconds, imageTokens, textTokens } from "./estimate";

describe("request estimate", () => {
  it("counts text and pictures", () => {
    expect(textTokens("abcd".repeat(95))).toBe(100);
    expect(textTokens("漢字")).toBe(2);
    expect(imageTokens(750, 100)).toBe(100);
    expect(imageTokens(4_000, 4_000)).toBe(1_600);
  });

  it("takes longer for code and more reasoning, and says nothing unmeasured", () => {
    const measured = { tokensPerSecond: 50, outputTokens: 1_000 };
    const at = (prompt: string, effort: string) =>
      estimateSeconds({ measured, complexity: complexityOf(prompt), effort, inputTokens: 0 });
    expect(at("hello", "medium")).toBe(8);
    expect(at("fix this bug", "high")).toBe(42);
    expect(
      estimateSeconds({
        measured: undefined,
        complexity: "code",
        effort: "high",
        inputTokens: 10,
      }),
    ).toBeNull();
  });
});
