import { describe, expect, it } from "vite-plus/test";

import { type AccountBudget, accountSpend, budgetPeriod, usageWindow } from "./budget";

// Local times, so the calendar boundaries hold in any time zone.
const at = (month: number, day: number, hour = 0, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime();

const bucket = (
  input: number,
  output: number,
  usd: { input: number; output: number },
  costSource: "modelPriced" | "unpriced" = "modelPriced",
) => ({
  totals: {
    uncachedInputTokens: input,
    cachedInputTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: output,
    reasoningTokens: 0,
  },
  costUsd: usd.input + usd.output,
  categoryCostUsd: { input: usd.input, cacheRead: 0, cacheWrite: 0, output: usd.output },
  costSource,
});

describe("accountSpend", () => {
  const budget: AccountBudget = { cycle: "monthly" };

  it("converts the recorded dollars into euros", () => {
    const spend = accountSpend(
      [bucket(1_000_000, 200_000, { input: 3, output: 3 }), bucket(0, 0, { input: 4, output: 0 })],
      budget,
      0.9,
    );
    expect(spend.spentEur).toBeCloseTo(9);
    expect(spend.totalTokens).toBe(1_200_000);
    expect(spend.autoInput).toBeCloseTo(6.3);
    expect(spend.autoOutput).toBeCloseTo(13.5);
  });

  it("uses the user's euro rates, keeping the recorded price for a side left unset", () => {
    const usage = [bucket(2_000_000, 1_000_000, { input: 6, output: 15 })];
    expect(
      accountSpend(usage, { ...budget, inputEurPerM: 1, outputEurPerM: 2 }, 0.9).spentEur,
    ).toBeCloseTo(4);
    expect(accountSpend(usage, { ...budget, inputEurPerM: 1 }, 0.9).spentEur).toBeCloseTo(15.5);
  });

  it("costs nothing for a free model and flags an unpriced one until a rate is set", () => {
    const local = [bucket(500, 500, { input: 0, output: 0 })];
    expect(accountSpend(local, budget, 0.92).spentEur).toBe(0);
    const unknown = [bucket(500, 500, { input: 0, output: 0 }, "unpriced")];
    expect(accountSpend(unknown, budget, 0.92).unpriced).toBe(true);
    expect(accountSpend(unknown, { ...budget, inputEurPerM: 1 }, 0.92).unpriced).toBe(false);
  });

  it("is zero with nothing recorded", () => {
    expect(accountSpend([], budget, 0.92)).toMatchObject({
      spentEur: 0,
      totalTokens: 0,
      autoInput: null,
    });
  });
});

describe("quota reset", () => {
  it("starts a new period at each calendar boundary", () => {
    expect(budgetPeriod({ cycle: "daily" }, at(12, 26, 23, 59))).toEqual({
      startMs: at(12, 26),
      resetMs: at(12, 27),
    });
    expect(budgetPeriod({ cycle: "daily" }, at(12, 27)).startMs).toBe(at(12, 27));
    // 26 December 2026 is a Saturday.
    expect(budgetPeriod({ cycle: "weekly" }, at(12, 26, 20))).toEqual({
      startMs: at(12, 21),
      resetMs: at(12, 28),
    });
    expect(budgetPeriod({ cycle: "monthly" }, at(12, 26))).toEqual({
      startMs: at(12, 1),
      resetMs: new Date(2027, 0, 1).getTime(),
    });
  });

  it("rolls five-hour windows from their anchor", () => {
    const budget: AccountBudget = { cycle: "5h", anchorMs: at(12, 26, 10) };
    expect(budgetPeriod(budget, at(12, 26, 14, 59)).startMs).toBe(at(12, 26, 10));
    expect(budgetPeriod(budget, at(12, 26, 15))).toEqual({
      startMs: at(12, 26, 15),
      resetMs: at(12, 26, 20),
    });
  });

  it("counts from a custom date once it has passed", () => {
    const budget: AccountBudget = {
      cycle: "custom",
      anchorMs: at(12, 20),
      customResetMs: at(12, 26, 20),
    };
    expect(budgetPeriod(budget, at(12, 26, 19))).toEqual({
      startMs: at(12, 20),
      resetMs: at(12, 26, 20),
    });
    expect(budgetPeriod(budget, at(12, 26, 20))).toEqual({
      startMs: at(12, 26, 20),
      resetMs: null,
    });
  });

  it("asks for usage from the new period only, with a window that stays put", () => {
    const budget: AccountBudget = { cycle: "5h", anchorMs: at(12, 26, 10) };
    const read = (now: number) => usageWindow(budgetPeriod(budget, now), now);
    expect(read(at(12, 26, 11))).toEqual(read(at(12, 26, 14)));
    expect(read(at(12, 26, 16)).sinceTime).toBe(new Date(at(12, 26, 15)).toISOString());

    const open = { startMs: at(12, 26, 20), resetMs: null };
    expect(usageWindow(open, at(12, 26, 20))).toEqual(usageWindow(open, at(12, 26, 21)));
    expect(usageWindow(open, at(12, 26, 20)).resolution).toBeUndefined();
  });
});
