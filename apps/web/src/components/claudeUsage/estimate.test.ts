import { describe, expect, it } from "vite-plus/test";

import {
  complexityOf,
  estimateSeconds,
  imageTokens,
  remainingSeconds,
  textTokens,
} from "./estimate";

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

  it("recounts the time left from the speed seen, else from the usual duration", () => {
    const at = (elapsedMs: number, generated: number) =>
      remainingSeconds({ elapsedMs, expectedMs: 40_000, generated, expectedOutput: 1_000 });
    expect(at(1_000, 0)).toBe(39);
    expect(at(10_000, 200)).toBe(40);
    expect(at(10_000, 500)).toBe(10);
    expect(at(50_000, 1_200)).toBe(0);
    expect(
      remainingSeconds({ elapsedMs: 0, expectedMs: undefined, generated: 0, expectedOutput: null }),
    ).toBeNull();
  });
});
