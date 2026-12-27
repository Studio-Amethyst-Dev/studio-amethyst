import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { type Effort, reasoningTokens } from "./engine";
import type { Complexity } from "./estimate";

/** Writing speed by model family, in visible tokens a second, until this device measured its own. */
function profileSpeed(driver: string, model: string, effort: Effort): number {
  if (/ollama/i.test(`${driver} ${model}`)) return 30;
  if (/haiku/i.test(model)) return 130;
  if (/sonnet/i.test(model)) return 75;
  if (/opus|fable/i.test(model)) return 40;
  if (/(^|[/ -])o[34](-|$)/i.test(model)) {
    return effort === "off" || effort === "minimal" || effort === "low"
      ? 90
      : effort === "medium"
        ? 65
        : 45;
  }
  if (/flash/i.test(model)) return 150;
  if (/gemini|(^|[/ -])pro(-|$)/i.test(model)) return 70;
  if (/mini|nano/i.test(model)) return 140;
  if (/gpt|codex/i.test(model)) return 85;
  if (driver === "claudeAgent") return 75;
  if (driver === "codex") return 85;
  if (driver === "antigravity") return 150;
  return 70;
}

const Average = Schema.Struct({
  speed: Schema.optional(Schema.Number),
  output: Schema.optional(Schema.Number),
  /** Time to the first visible word, by thinking level. */
  thinking: Schema.Record(Schema.String, Schema.Number),
});
export type Learned = typeof Average.Type;

export interface EtaPlan {
  readonly speed: number;
  readonly thinkingMs: number;
  readonly outputTokens: number;
}

const OUTPUT: Record<Complexity, number> = { simple: 300, search: 800, code: 2_000 };

export function planEta(input: {
  readonly driver: string;
  readonly model: string;
  readonly effort: Effort;
  readonly complexity: Complexity;
  readonly inputTokens: number;
  readonly learned: Learned | undefined;
}): EtaPlan {
  const { driver, model, effort, complexity, learned } = input;
  const speed = learned?.speed ?? profileSpeed(driver, model, effort);
  // A local model reads its prompt far slower, and starts sooner.
  const local = /ollama/i.test(`${driver} ${model}`);
  const prefill = (local ? 0.5 : 1.5) + input.inputTokens / (local ? 600 : 40_000);
  return {
    speed,
    thinkingMs:
      learned?.thinking[effort] ?? (prefill + reasoningTokens(effort, complexity) / speed) * 1_000,
    outputTokens: learned?.output ?? OUTPUT[complexity],
  };
}

export interface Eta {
  readonly sampledAt: number;
  /** When the visible text last grew. */
  readonly changedAt: number;
  readonly visible: number;
  /** Null until measured while the reply was being written. */
  readonly speed: number | null;
  readonly activeMs: number;
  readonly activeTokens: number;
  readonly firstVisibleMs: number | null;
  /** Watched from before the first word, so the thinking time is a real one. */
  readonly sawStart: boolean;
  readonly remainingSeconds: number;
}

const FLOOR = 3;
const CEILING = 30 * 60;
const clamp = (seconds: number) => Math.min(CEILING, Math.max(FLOOR, seconds));

/** One sample of a running turn, taken about once a second. */
export function stepEta(
  previous: Eta | undefined,
  sample: {
    readonly nowMs: number;
    readonly startMs: number;
    readonly visible: number;
    readonly plan: EtaPlan;
  },
): Eta {
  const { nowMs, startMs, visible, plan } = sample;
  if (previous && nowMs - previous.sampledAt < 900) return previous;
  const writing = visible > 0;
  let { speed = null, activeMs = 0, activeTokens = 0 } = previous ?? {};
  const grew = previous !== undefined && visible > previous.visible;
  const gap = previous ? nowMs - previous.changedAt : 0;
  // Only text arriving steadily says how fast it is written: a pause is a tool or thinking.
  if (grew && previous.visible > 0 && gap <= 3_000) {
    const added = visible - previous.visible;
    speed = 0.25 * (added / (gap / 1_000)) + 0.75 * (speed ?? plan.speed);
    activeMs += gap;
    activeTokens += added;
  }

  let remainingSeconds: number;
  if (!writing) {
    // The thinking counts down once; past it, only the writing is left.
    const thinking = Math.max(FLOOR, (plan.thinkingMs - (nowMs - startMs)) / 1_000);
    remainingSeconds = clamp(thinking + plan.outputTokens / plan.speed);
  } else {
    const { outputTokens } = plan;
    // A reply longer than expected keeps a short tail instead of growing the estimate.
    const left = Math.max(outputTokens - visible, Math.min(visible * 0.15, outputTokens * 0.2));
    const raw = clamp(left / (speed ?? plan.speed));
    if (!previous) remainingSeconds = raw;
    else {
      const target = previous.remainingSeconds - (nowMs - previous.sampledAt) / 1_000;
      remainingSeconds = clamp(
        raw < target ? target + (raw - target) * 0.25 : Math.min(previous.remainingSeconds, raw),
      );
    }
  }

  return {
    sampledAt: nowMs,
    changedAt: grew || !previous ? nowMs : previous.changedAt,
    visible,
    speed,
    activeMs,
    activeTokens,
    firstVisibleMs: previous?.firstVisibleMs ?? (writing ? nowMs - startMs : null),
    sawStart: previous?.sawStart ?? !writing,
    remainingSeconds,
  };
}

const blend = (known: number | undefined, value: number) =>
  known === undefined ? value : Math.round((known * 0.7 + value * 0.3) * 10) / 10;

/** Folds a finished turn into what this connector and model usually do. */
function learnEta(
  known: Learned | undefined,
  eta: Eta,
  effort: Effort,
  outputTokens: number,
): Learned {
  const steady = eta.activeMs >= 2_000 && eta.activeTokens >= 50;
  const speed = steady
    ? blend(known?.speed, eta.activeTokens / (eta.activeMs / 1_000))
    : known?.speed;
  const output = outputTokens > 0 ? blend(known?.output, outputTokens) : known?.output;
  return {
    ...(speed === undefined ? {} : { speed }),
    ...(output === undefined ? {} : { output }),
    thinking:
      steady && eta.sawStart && eta.firstVisibleMs !== null
        ? { ...known?.thinking, [effort]: blend(known?.thinking[effort], eta.firstVisibleMs) }
        : (known?.thinking ?? {}),
  };
}

const KEY = "t3code:eta-calibration:v1";
const Store = Schema.Record(Schema.String, Average);
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Store));

function readStore(): typeof Store.Type {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === null ? {} : Option.getOrElse(decode(raw), () => ({}));
  } catch {
    return {};
  }
}

export const readLearned = (driver: string, model: string): Learned | undefined =>
  readStore()[`${driver} ${model}`];

/** The running turns, kept outside the components so switching discussions loses nothing. */
const running = new Map<string, Eta>();

export const etaOf = (runId: string) => running.get(runId);

export function sampleEta(runId: string, sample: Parameters<typeof stepEta>[1]): Eta {
  const next = stepEta(running.get(runId), sample);
  running.set(runId, next);
  // Turns abandoned while another discussion was open are never finished here.
  if (running.size > 20) running.delete(running.keys().next().value!);
  return next;
}

export function finishEta(
  runId: string,
  turn: {
    readonly driver: string;
    readonly model: string;
    readonly effort: Effort;
    readonly outputTokens: number;
  },
): void {
  const eta = running.get(runId);
  if (!eta) return;
  running.delete(runId);
  const store = readStore();
  const key = `${turn.driver} ${turn.model}`;
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        ...store,
        [key]: learnEta(store[key], eta, turn.effort, turn.outputTokens),
      }),
    );
  } catch {
    // Storage is unavailable: nothing is learned.
  }
}

/** The whole time of a turn, before it starts. */
export function turnSeconds(input: Parameters<typeof planEta>[0]): number {
  const plan = planEta(input);
  return Math.round(plan.thinkingMs / 1_000 + plan.outputTokens / plan.speed);
}
