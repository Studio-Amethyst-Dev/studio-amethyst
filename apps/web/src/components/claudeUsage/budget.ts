import type { UsageBucket, UsageProviderKind, UsageSummaryInput } from "@t3tools/contracts/usage";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

export const BUDGET_CYCLES = ["5h", "daily", "weekly", "monthly", "custom"] as const;
export type BudgetCycle = (typeof BUDGET_CYCLES)[number];

const AccountBudget = Schema.Struct({
  cycle: Schema.Literals(BUDGET_CYCLES),
  budgetEur: Schema.optional(Schema.Number),
  tokenCap: Schema.optional(Schema.Number),
  inputEurPerM: Schema.optional(Schema.Number),
  outputEurPerM: Schema.optional(Schema.Number),
  /** For 5h, when a window starts; for custom, when the period being counted started. */
  anchorMs: Schema.optional(Schema.Number),
  customResetMs: Schema.optional(Schema.Number),
});
export type AccountBudget = typeof AccountBudget.Type;

const Budgets = Schema.Struct({
  /** Costs are measured in US dollars; this turns them into euros. */
  eurPerUsd: Schema.Number,
  accounts: Schema.Record(Schema.String, AccountBudget),
});

const NO_BUDGETS: typeof Budgets.Type = { eurPerUsd: 0.92, accounts: {} };
const NO_BUDGET: AccountBudget = { cycle: "monthly" };

export function useBudgets() {
  const [budgets, setBudgets] = useLocalStorage("t3code:budgets:v1", NO_BUDGETS, Budgets);
  return {
    eurPerUsd: budgets.eurPerUsd,
    budgetFor: (instanceId: string) => budgets.accounts[instanceId] ?? NO_BUDGET,
    setEurPerUsd: (eurPerUsd: number) => setBudgets((current) => ({ ...current, eurPerUsd })),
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

/** Tokens and euros for the recorded usage. A rate the user set replaces the recorded price. */
export function accountSpend(
  buckets: ReadonlyArray<
    Pick<UsageBucket, "totals" | "costUsd" | "categoryCostUsd" | "costSource">
  >,
  budget: AccountBudget,
  eurPerUsd: number,
) {
  let inputTokens = 0;
  let outputTokens = 0;
  let inputUsd = 0;
  let outputUsd = 0;
  let costUsd = 0;
  let unpriced = false;
  for (const bucket of buckets) {
    const { totals } = bucket;
    inputTokens +=
      totals.uncachedInputTokens + totals.cachedInputTokens + totals.cacheCreationTokens;
    // Reasoning is already part of output.
    outputTokens += totals.outputTokens;
    costUsd += bucket.costUsd;
    const split = bucket.categoryCostUsd;
    if (split) {
      inputUsd += split.input + split.cacheRead + split.cacheWrite;
      outputUsd += split.output;
    }
    if (bucket.costSource === "unpriced") unpriced = true;
  }
  const autoInput = inputTokens > 0 ? ((inputUsd * eurPerUsd) / inputTokens) * 1e6 : null;
  const autoOutput = outputTokens > 0 ? ((outputUsd * eurPerUsd) / outputTokens) * 1e6 : null;
  const manual = budget.inputEurPerM !== undefined || budget.outputEurPerM !== undefined;
  const spentEur = manual
    ? (inputTokens * (budget.inputEurPerM ?? autoInput ?? 0) +
        outputTokens * (budget.outputEurPerM ?? autoOutput ?? 0)) /
      1e6
    : costUsd * eurPerUsd;
  return {
    totalTokens: inputTokens + outputTokens,
    autoInput,
    autoOutput,
    spentEur,
    unpriced: unpriced && !manual,
  };
}
