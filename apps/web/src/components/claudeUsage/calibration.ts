import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/**
 * How much of its session window one unit costs an account, learned from the finished turns: the
 * provider's percentage before and after, against the units they spent.
 */
const State = Schema.Struct({
  ratios: Schema.Record(Schema.String, Schema.Number),
  pending: Schema.Record(
    Schema.String,
    Schema.Struct({
      percent: Schema.Number,
      resetsAt: Schema.String,
      units: Schema.Number,
      /** Empty once turns of several models are waiting together. */
      model: Schema.String,
    }),
  ),
});
export type Calibration = typeof State.Type;
export const NO_CALIBRATION: Calibration = { ratios: {}, pending: {} };

interface Window {
  readonly usedPercent: number;
  readonly resetsAt?: string | undefined;
}

/** A turn starts: remembers where the window stands, unless turns still wait to be measured. */
export function beginTurn(state: Calibration, account: string, window: Window): Calibration {
  const resetsAt = window.resetsAt ?? "";
  const waiting = state.pending[account];
  if (waiting && waiting.units > 0 && waiting.resetsAt === resetsAt) return state;
  const next = { percent: window.usedPercent, resetsAt, units: 0, model: "" };
  return { ...state, pending: { ...state.pending, [account]: next } };
}

export function endTurn(
  state: Calibration,
  account: string,
  model: string,
  units: number,
): Calibration {
  const waiting = state.pending[account];
  if (!waiting || units <= 0) return state;
  const next = {
    ...waiting,
    units: waiting.units + units,
    model: waiting.units === 0 || waiting.model === model ? model : "",
  };
  return { ...state, pending: { ...state.pending, [account]: next } };
}

/** Once the provider's percentage moved, what the waiting turns cost becomes known. */
export function settle(state: Calibration, account: string, window: Window): Calibration {
  const waiting = state.pending[account];
  if (!waiting || waiting.units <= 0) return state;
  const resetsAt = window.resetsAt ?? "";
  const rose = window.usedPercent - waiting.percent;
  if (waiting.resetsAt === resetsAt && rose <= 0) return state;
  const pending = {
    ...state.pending,
    [account]: { percent: window.usedPercent, resetsAt, units: 0, model: "" },
  };
  if (waiting.resetsAt !== resetsAt) return { ...state, pending };
  const ratios = { ...state.ratios };
  const sample = rose / waiting.units;
  for (const key of [account, ...(waiting.model ? [`${account}:${waiting.model}`] : [])]) {
    const known = ratios[key];
    // Use of the same account elsewhere inflates a sample, so one may only move so far.
    ratios[key] =
      known === undefined
        ? sample
        : known * 0.7 + Math.min(known * 3, Math.max(known / 3, sample)) * 0.3;
  }
  return { ratios, pending };
}

export const calibratedRatio = (state: Calibration, account: string, model: string) =>
  state.ratios[`${account}:${model}`] ?? state.ratios[account];

const KEY = "t3code:quota-calibration:v1";
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(State));

export function readCalibration(): Calibration {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === null ? NO_CALIBRATION : Option.getOrElse(decode(raw), () => NO_CALIBRATION);
  } catch {
    return NO_CALIBRATION;
  }
}

export function updateCalibration(change: (state: Calibration) => Calibration): void {
  const current = readCalibration();
  const next = change(current);
  if (next === current) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is unavailable: nothing is learned.
  }
}
