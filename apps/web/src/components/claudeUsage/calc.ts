/**
 * The estimate of a turn, what it costs, and what it learns from the real figures. No React and no
 * network, so the composer and the watcher of finished replies count the same way.
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { Effort } from "./engine";
import { reasoningTokens } from "./engine";
import type { Complexity, ContentKind } from "./estimate";

/** The system prompt and tools a connector sends with the first request of a session. */
export function overheadOf(driver: string): number {
  if (driver === "claudeAgent") return 14_000;
  return [
    "codex",
    "cursor",
    "githubCopilot",
    "opencode",
    "grok",
    "antigravity",
    "kiro",
    "pi",
    "muse",
  ].includes(driver)
    ? 8_000
    : 2_000;
}

/** Files read and command output an agent pulls into the context while it works. */
const TOOLS: Record<Complexity, number> = { simple: 500, search: 6_000, code: 15_000 };
const REPLY: Record<Complexity, number> = { simple: 300, search: 800, code: 2_000 };
const EFFORT_ACTIVITY: Record<Effort, number> = {
  off: 0.6,
  minimal: 0.7,
  low: 0.8,
  medium: 1,
  high: 1.3,
  xhigh: 1.6,
  max: 2,
};

export interface Raw {
  readonly input: number;
  readonly reasoning: number;
  readonly output: number;
  readonly tools: number;
  readonly engaged: number;
}

export function rawEstimate(turn: {
  readonly driver: string;
  readonly effort: Effort;
  readonly complexity: Complexity;
  readonly promptTokens: number;
  /** Context already held by the session; 0 for a new one. */
  readonly history: number;
  readonly expectedOutput?: number | null | undefined;
}): Raw {
  // A session's history already holds the connector's own instructions.
  const input = (turn.history || overheadOf(turn.driver)) + turn.promptTokens;
  const reasoning = turn.effort === "off" ? 0 : reasoningTokens(turn.effort, turn.complexity);
  const output = turn.expectedOutput ?? REPLY[turn.complexity];
  const tools = Math.round(TOOLS[turn.complexity] * EFFORT_ACTIVITY[turn.effort]);
  return { input, reasoning, output, tools, engaged: input + reasoning + output + tools };
}

const Profile = Schema.Struct({
  /** Real tokens and time over the estimated ones. */
  tokens: Schema.Number,
  time: Schema.Number,
  /** Part of the context the provider served from its cache. */
  cacheShare: Schema.Number,
  /** Average relative error of the estimate before each turn taught it. */
  error: Schema.Number,
  samples: Schema.Number,
});
export type Profile = typeof Profile.Type;
const Profiles = Schema.Record(Schema.String, Profile);
export type Profiles = typeof Profiles.Type;

export const profileKey = (parts: {
  readonly driver: string;
  readonly model: string;
  readonly effort: Effort;
  readonly language: ContentKind;
  readonly engine: string;
}) => [parts.driver, parts.model, parts.effort, parts.language, parts.engine].join("|");

const clamp = (value: number) => Math.min(8, Math.max(0.15, value));
const blend = (known: number | undefined, value: number) =>
  known === undefined ? value : known * 0.6 + value * 0.4;

export function learn(
  known: Profile | undefined,
  turn: {
    readonly estimatedTokens: number;
    readonly actualTokens: number;
    readonly estimatedSeconds: number;
    readonly actualSeconds: number;
    readonly cacheShare: number;
  },
): Profile | undefined {
  if (turn.actualTokens <= 0 || turn.estimatedTokens <= 0) return known;
  const predicted = turn.estimatedTokens * (known?.tokens ?? 1);
  const error = Math.min(1, Math.abs(predicted - turn.actualTokens) / turn.actualTokens);
  const timed = turn.actualSeconds > 0 && turn.estimatedSeconds > 0;
  return {
    tokens: blend(known?.tokens, clamp(turn.actualTokens / turn.estimatedTokens)),
    time: timed
      ? blend(known?.time, clamp(turn.actualSeconds / turn.estimatedSeconds))
      : (known?.time ?? 1),
    cacheShare: blend(known?.cacheShare, turn.cacheShare),
    error: blend(known?.error, error),
    samples: (known?.samples ?? 0) + 1,
  };
}

/** Null until a turn was measured. */
export const precision = (profile: Profile | undefined) =>
  profile === undefined ? null : Math.round((1 - profile.error) * 100);

export function overallPrecision(profiles: Profiles): number | null {
  const list = Object.values(profiles);
  const samples = list.reduce((sum, entry) => sum + entry.samples, 0);
  if (samples === 0) return null;
  const error = list.reduce((sum, entry) => sum + entry.error * entry.samples, 0) / samples;
  return Math.round((1 - error) * 100);
}

export const CALIBRATION_KEY = "t3code:estimate-profiles:v1";
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Profiles));

export function readProfiles(): Profiles {
  try {
    const raw = window.localStorage.getItem(CALIBRATION_KEY);
    return raw === null ? {} : Option.getOrElse(decode(raw), () => ({}));
  } catch {
    return {};
  }
}

export function learnProfile(key: string, turn: Parameters<typeof learn>[1]): void {
  const profiles = readProfiles();
  const next = learn(profiles[key], turn);
  if (next === undefined) return;
  try {
    window.localStorage.setItem(CALIBRATION_KEY, JSON.stringify({ ...profiles, [key]: next }));
  } catch {
    // Storage is unavailable: nothing is learned.
  }
}

/** Forgets everything every estimator learned on this device. */
export function resetCalibration(): void {
  for (const key of [
    CALIBRATION_KEY,
    "t3code:eta-calibration:v1",
    "t3code:quota-calibration:v1",
    "t3code:model-speeds:v1",
  ]) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing was stored.
    }
  }
}

export interface Usage {
  /** Everything read, cache included. */
  readonly input: number;
  readonly cached: number;
  readonly cacheWrite: number;
  readonly output: number;
}

export const NO_USAGE: Usage = { input: 0, cached: 0, cacheWrite: 0, output: 0 };

export const addUsage = (left: Usage, right: Usage): Usage => ({
  input: left.input + right.input,
  cached: left.cached + right.cached,
  cacheWrite: left.cacheWrite + right.cacheWrite,
  output: left.output + right.output,
});

/** US dollars per token. */
export interface Rate {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number | null;
  readonly cacheWrite: number;
}

export function costUsd(usage: Usage, rate: Rate): number {
  const fresh = Math.max(0, usage.input - usage.cached - usage.cacheWrite);
  return (
    fresh * rate.input +
    usage.cached * (rate.cacheRead ?? rate.input) +
    usage.cacheWrite * rate.cacheWrite +
    usage.output * rate.output
  );
}

/** What the provider's prompt cache spared, as money and as full-price tokens. */
export function cacheSaving(usage: Usage, rate: Rate): { usd: number; tokens: number } {
  if (rate.cacheRead === null || rate.input <= 0) return { usd: 0, tokens: 0 };
  const discount = Math.max(0, rate.input - rate.cacheRead);
  return {
    usd: usage.cached * discount,
    tokens: Math.round(usage.cached * (discount / rate.input)),
  };
}

interface Turn {
  readonly runAttemptId: string | null;
  readonly turnTokenUsage?: TokenFields | undefined;
  readonly tokenUsage?: TokenFields | undefined;
}
interface TokenFields {
  readonly inputTokens?: number | undefined;
  readonly cachedInputTokens?: number | undefined;
  readonly cacheCreationTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
}

/** What the provider counted for one run. */
export function runUsage(
  projection: {
    readonly attempts: ReadonlyArray<{ readonly id: string; readonly runId: string }>;
    readonly providerTurns: ReadonlyArray<Turn>;
  },
  runId: string,
): Usage {
  const attempts = new Set(
    projection.attempts.flatMap((attempt) => (attempt.runId === runId ? [attempt.id] : [])),
  );
  return projection.providerTurns.reduce<Usage>((sum, turn) => {
    if (turn.runAttemptId === null || !attempts.has(turn.runAttemptId)) return sum;
    const usage = turn.turnTokenUsage ?? turn.tokenUsage;
    return addUsage(sum, {
      input: usage?.inputTokens ?? 0,
      cached: usage?.cachedInputTokens ?? 0,
      cacheWrite: usage?.cacheCreationTokens ?? 0,
      output: usage?.outputTokens ?? 0,
    });
  }, NO_USAGE);
}
