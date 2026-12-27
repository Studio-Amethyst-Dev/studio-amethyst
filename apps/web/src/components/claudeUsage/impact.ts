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

/** The window a request is measured against: the running session's, when the provider has one. */
export function requestWindow(
  windows: ReadonlyArray<ServerProviderUsageWindow>,
): ServerProviderUsageWindow | undefined {
  return windows.find((window) => window.kind === "session") ?? tightestWindow(windows);
}

/**
 * A window's percentage while a reply is being written: the provider's figure, or what it was
 * when the reply started plus what was written since, whichever is higher.
 */
export function liveUsedPercent(input: {
  readonly officialPercent: number;
  readonly startPercent: number;
  readonly liveTokens: number;
  readonly recordedTokens: number;
}): number {
  const added = limitImpact({
    requestTokens: input.liveTokens,
    usedPercent: input.startPercent,
    recordedTokens: input.recordedTokens,
  }).percent;
  return Math.min(100, Math.max(input.officialPercent, input.startPercent + (added ?? 0)));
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

/** From this share of a window on, the alert needs no estimate. */
const NEARLY_FULL = 95;

/**
 * What a request takes out of what is left, and whether to raise the alarm. A provider's window
 * only gives a percentage, so an estimate of the request's weight is shown but never alarms: use
 * made elsewhere, or nothing recorded yet, would make any request look too large. Only the budget
 * the user set, counted from the same records as the request, is known well enough for that.
 */
export function requestImpact(input: {
  readonly requestTokens: number;
  readonly usedPercent: number;
  readonly recordedTokens: number;
  /** The share of the window one token was measured to cost. */
  readonly learnedRatio?: number | undefined;
  /** The plan's indicative size, while nothing is recorded. */
  readonly planTokens?: number | undefined;
  readonly ownBudget: boolean;
}): LimitImpact {
  const { percent: recorded, left } = limitImpact(input);
  const percent =
    input.learnedRatio !== undefined
      ? input.requestTokens * input.learnedRatio
      : input.planTokens
        ? (input.requestTokens * 100) / input.planTokens
        : recorded;
  const exceeds =
    input.usedPercent >= NEARLY_FULL || (input.ownBudget && percent !== null && percent > left);
  return { percent, left, exceeds };
}
