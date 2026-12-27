import { describe, expect, it } from "vite-plus/test";

import { limitImpact, requestImpact } from "./impact";

describe("limitImpact", () => {
  it("weighs a request against what the window already used", () => {
    // 100 000 tokens made 20 %, so 50 000 more make 10 %.
    const usage = { usedPercent: 20, recordedTokens: 100_000 };
    expect(limitImpact({ ...usage, requestTokens: 50_000 })).toEqual({
      percent: 10,
      left: 80,
      exceeds: false,
    });
    expect(limitImpact({ ...usage, requestTokens: 500_000 }).exceeds).toBe(true);
  });

  it("gives no figure without recorded usage, but still warns on a full window", () => {
    expect(
      limitImpact({ requestTokens: 10, usedPercent: 40, recordedTokens: 0 }).percent,
    ).toBeNull();
    expect(limitImpact({ requestTokens: 10, usedPercent: 100, recordedTokens: 0 }).exceeds).toBe(
      true,
    );
  });
});

describe("requestImpact", () => {
  // A first start: 31 % used, nothing recorded here, only the plan's indicative size.
  const first = { requestTokens: 7_048, usedPercent: 31, recordedTokens: 0, ownBudget: false };

  it("never alarms on an estimate of a provider's window", () => {
    expect(requestImpact({ ...first, planTokens: 1_000 }).exceeds).toBe(false);
    expect(requestImpact({ ...first, recordedTokens: 10 }).exceeds).toBe(false);
    expect(requestImpact({ ...first, learnedRatio: 0.02 }).exceeds).toBe(false);
  });

  it("alarms on a nearly full window, or past the user's own budget", () => {
    expect(requestImpact({ ...first, usedPercent: 95 }).exceeds).toBe(true);
    expect(requestImpact({ ...first, recordedTokens: 10, ownBudget: true }).exceeds).toBe(true);
  });
});
