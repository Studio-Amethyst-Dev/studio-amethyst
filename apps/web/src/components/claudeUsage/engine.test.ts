import { describe, expect, it } from "vite-plus/test";

import { beginTurn, calibratedRatio, endTurn, NO_CALIBRATION, settle } from "./calibration";
import { effortOf, modelWeight, predictTurn, sessionUnits } from "./engine";

describe("request pre-calculation", () => {
  it("adds thinking to the time, and weighs what is written and the model", () => {
    const measured = { tokensPerSecond: 100, outputTokens: 1_000 };
    const turn = predictTurn({
      backend: "claude",
      effort: effortOf([{ id: "effort", value: "high" }], "claude"),
      complexity: "code",
      measured,
      inputTokens: 40_000,
    });
    expect(turn).toEqual({ reasoning: 10_000, output: 1_400, seconds: 117 });
    expect(effortOf(undefined, "ollama")).toBe("off");
    const weight = modelWeight("claude", "claude-opus-5");
    expect(sessionUnits({ input: 100, generated: 100, weight })).toBe(6_000);
  });

  it("learns what a unit costs once the provider's percentage moves", () => {
    const window = { usedPercent: 10, resetsAt: "a" };
    let state = beginTurn(NO_CALIBRATION, "me", window);
    state = endTurn(state, "me", "opus", 1_000);
    state = settle(state, "me", window);
    expect(calibratedRatio(state, "me", "opus")).toBeUndefined();
    state = settle(state, "me", { usedPercent: 12, resetsAt: "a" });
    expect(calibratedRatio(state, "me", "opus")).toBe(0.002);
  });
});
