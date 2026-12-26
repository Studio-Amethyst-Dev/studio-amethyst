import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";

import type { AccountBudget } from "./budget";

const HOUR_MS = 3_600_000;
const WINDOW_HOURS = { session: 5, weekly: 7 * 24, monthly: 30 * 24, other: 24 };

/** The window that runs out first, which is the one a request can overrun. */
export function tightestWindow(
  windows: ReadonlyArray<ServerProviderUsageWindow>,
): ServerProviderUsageWindow | undefined {
  return windows.toSorted((left, right) => right.usedPercent - left.usedPercent)[0];
}

/** The period to read recorded usage for, to match one of the provider's windows. */
export function windowBudget(window: ServerProviderUsageWindow, nowMs: number): AccountBudget {
  const length = WINDOW_HOURS[window.kind] * HOUR_MS;
  const reset = window.resetsAt ? Date.parse(window.resetsAt) : Number.NaN;
  const resetMs = Number.isFinite(reset) && reset > nowMs ? reset : nowMs + HOUR_MS;
  return { cycle: "custom", anchorMs: resetMs - length, customResetMs: resetMs };
}

export interface LimitImpact {
  /** Null until there is recorded usage to compare the request with. */
  readonly percent: number | null;
  readonly left: number;
  readonly exceeds: boolean;
}

/**
 * Providers give percentages, not token allowances. What one token weighs is read from what the
 * window already used against the tokens recorded in it.
 */
export function limitImpact(input: {
  readonly requestTokens: number;
  readonly usedPercent: number;
  readonly recordedTokens: number;
}): LimitImpact {
  const left = Math.max(0, 100 - input.usedPercent);
  const percent =
    input.usedPercent > 0 && input.recordedTokens > 0
      ? (input.requestTokens * input.usedPercent) / input.recordedTokens
      : null;
  return { percent, left, exceeds: left === 0 || (percent !== null && percent > left) };
}
