import { describe, expect, it } from "vite-plus/test";

import { type Eta, type EtaPlan, stepEta } from "./eta";

const plan: EtaPlan = { speed: 100, thinkingMs: 10_000, outputTokens: 1_000 };

describe("live time left", () => {
  it("counts thinking down, measures only the writing, and never climbs", () => {
    const seen: number[] = [];
    let eta: Eta | undefined;
    const at = (second: number, visible: number) => {
      eta = stepEta(eta, { nowMs: second * 1_000, startMs: 0, visible, plan });
      seen.push(eta.remainingSeconds);
    };
    for (let second = 0; second <= 30; second += 1) at(second, 0);
    // Thinking ran long: what is left is the floor and the writing.
    expect(eta!.remainingSeconds).toBe(13);
    // Far slower than expected, then far past the expected length.
    for (let second = 31; second <= 80; second += 1) at(second, (second - 30) * 40);
    expect(eta!.speed).toBeCloseTo(40, 0);
    expect(eta!.remainingSeconds).toBeGreaterThanOrEqual(3);
    expect(seen.every((left, index) => index === 0 || left <= seen[index - 1]!)).toBe(true);
  });
});
