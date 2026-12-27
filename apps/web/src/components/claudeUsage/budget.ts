import type { UsageBucket, UsageProviderKind, UsageSummaryInput } from "@t3tools/contracts/usage";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { CURRENCIES, type Currency, DEFAULT_RATES, detectCurrency } from "./plans";

export const BUDGET_CYCLES = ["5h", "daily", "weekly", "monthly", "custom"] as const;
export type BudgetCycle = (typeof BUDGET_CYCLES)[number];

const AccountBudget = Schema.Struct({
  cycle: Schema.Literals(BUDGET_CYCLES),
  budgetEur: Schema.optional(Schema.Number),
  tokenCap: Schema.optional(Schema.Number),
  /** The price of a monthly plan, when the user set it. */
  monthlyEur: Schema.optional(Schema.Number),
  /** For 5h, when a window starts; for custom, when the period being counted started. */
  anchorMs: Schema.optional(Schema.Number),
  customResetMs: Schema.optional(Schema.Number),
  /** The plan the user picked, over the one the provider reports. */
  planId: Schema.optional(Schema.String),
  /** An API balance the user typed, and what that day had already spent then. */
  balance: Schema.optional(
    Schema.Struct({ amount: Schema.Number, atMs: Schema.Number, spentBefore: Schema.Number }),
  ),
});
export type AccountBudget = typeof AccountBudget.Type;

const Budgets = Schema.Struct({
  /** Absent until picked: the app's region decides. */
  currency: Schema.optional(Schema.Literals(CURRENCIES)),
  /** Costs are measured in US dollars; this turns them into the chosen currency, which every
   * amount of this store is in. */
  eurPerUsd: Schema.Number,
  accounts: Schema.Record(Schema.String, AccountBudget),
});

const NO_BUDGETS: typeof Budgets.Type = { eurPerUsd: 0.92, accounts: {} };
const NO_BUDGET: AccountBudget = { cycle: "monthly" };

export function useBudgets() {
  const [budgets, setBudgets] = useLocalStorage("t3code:budgets:v1", NO_BUDGETS, Budgets);
  const detected = detectCurrency(navigator.language);
  const currency = budgets.currency ?? detected;
  // The stored rate was typed for euros until a currency is picked.
  const eurPerUsd =
    budgets.currency !== undefined || currency === "EUR"
      ? budgets.eurPerUsd
      : DEFAULT_RATES[currency];
  return {
    currency,
    eurPerUsd,
    setCurrency: (next: Currency) =>
      setBudgets((current) => ({ ...current, currency: next, eurPerUsd: DEFAULT_RATES[next] })),
    budgetFor: (instanceId: string) => budgets.accounts[instanceId] ?? NO_BUDGET,
    setEurPerUsd: (eurPerUsd: number) =>
      setBudgets((current) => ({ ...current, currency, eurPerUsd })),
    setBudget: (instanceId: string, patch: Partial<AccountBudget>) =>
      setBudgets((current) => ({
        ...current,
        accounts: {
          ...current.accounts,
          [instanceId]: { ...(current.accounts[instanceId] ?? NO_BUDGET), ...patch },
        },
      })),
  };
}

const HOUR_MS = 3_600_000;

export interface Period {
  readonly startMs: number;
  /** Null once a custom date has passed and no new one was set. */
  readonly resetMs: number | null;
}

/** The period being counted. It moves on by itself, which is what resets the counters. */
export function budgetPeriod(budget: AccountBudget, nowMs: number): Period {
  const day = new Date(nowMs);
  day.setHours(0, 0, 0, 0);
  const after = (date: number, days: number) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next.getTime();
  };
  switch (budget.cycle) {
    case "5h": {
      const anchor = budget.anchorMs ?? day.getTime();
      const startMs = anchor + Math.floor((nowMs - anchor) / (5 * HOUR_MS)) * 5 * HOUR_MS;
      return { startMs, resetMs: startMs + 5 * HOUR_MS };
    }
    case "daily":
      return { startMs: day.getTime(), resetMs: after(day.getTime(), 1) };
    case "weekly": {
      const monday = after(day.getTime(), -((day.getDay() + 6) % 7));
      return { startMs: monday, resetMs: after(monday, 7) };
    }
    case "monthly":
      return {
        startMs: new Date(day.getFullYear(), day.getMonth(), 1).getTime(),
        resetMs: new Date(day.getFullYear(), day.getMonth() + 1, 1).getTime(),
      };
    case "custom": {
      const resetMs = budget.customResetMs;
      const startMs = budget.anchorMs ?? day.getTime();
      if (resetMs === undefined) return { startMs, resetMs: null };
      return nowMs < resetMs ? { startMs, resetMs } : { startMs: resetMs, resetMs: null };
    }
  }
}

const localDay = (ms: number) => {
  const date = new Date(ms);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

/** Hourly reads cover at most a day; longer periods start at midnight and read by day. */
export function usageWindow(period: Period, nowMs: number): UsageSummaryInput {
  const untilMs = period.resetMs ?? nowMs;
  // An open-ended period reads by day: an end of "now" would ask for a new scan every minute.
  const hourly = period.resetMs !== null && untilMs - period.startMs <= 25 * HOUR_MS;
  return {
    sinceDay: localDay(period.startMs),
    untilDay: localDay(hourly ? untilMs : nowMs),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(hourly
      ? {
          resolution: "hour" as const,
          sinceTime: new Date(period.startMs).toISOString(),
          untilTime: new Date(Math.min(untilMs, period.startMs + 24 * HOUR_MS)).toISOString(),
        }
      : {}),
  } as UsageSummaryInput;
}

const USAGE_KINDS: Readonly<Record<string, UsageProviderKind>> = {
  claudeAgent: "claude",
  codex: "codex",
  opencode: "opencode",
  cursor: "cursor",
  grok: "grok",
  antigravity: "antigravity",
  pi: "pi",
  muse: "muse",
  githubCopilot: "githubCopilot",
};

/** Null for agents T3 Code keeps no usage records for. */
export const usageKind = (driver: string): UsageProviderKind | null => USAGE_KINDS[driver] ?? null;

/** Tokens and euros for the usage T3 Code recorded, at its own prices. */
export function accountSpend(
  buckets: ReadonlyArray<Pick<UsageBucket, "totals" | "costUsd" | "costSource">>,
  eurPerUsd: number,
) {
  let totalTokens = 0;
  let costUsd = 0;
  let weightedTokens = 0;
  let unpriced = false;
  for (const bucket of buckets) {
    const { totals } = bucket;
    // Reasoning is already part of output.
    totalTokens +=
      totals.uncachedInputTokens +
      totals.cachedInputTokens +
      totals.cacheCreationTokens +
      totals.outputTokens;
    // A provider's limit counts a cached read for far less than a new token.
    weightedTokens +=
      totals.uncachedInputTokens +
      totals.cacheCreationTokens +
      totals.outputTokens +
      totals.cachedInputTokens / 10;
    costUsd += bucket.costUsd;
    if (bucket.costSource === "unpriced") unpriced = true;
  }
  return { totalTokens, weightedTokens, spentEur: costUsd * eurPerUsd, unpriced };
}
