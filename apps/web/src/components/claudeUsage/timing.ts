import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

const Speeds = Schema.Record(
  Schema.String,
  Schema.Struct({ tokensPerSecond: Schema.Number, outputTokens: Schema.Number }),
);
const NO_SPEEDS: typeof Speeds.Type = {};

/** What each model's replies measured in the threads opened here. */
export function useModelSpeeds() {
  return useLocalStorage("t3code:model-speeds:v1", NO_SPEEDS, Speeds);
}

const Durations = Schema.Record(Schema.String, Schema.Number);
const NO_DURATIONS: typeof Durations.Type = {};

/** How long each model's replies took in the threads opened here, in milliseconds. */
export function useReplyDurations() {
  return useLocalStorage("t3code:reply-durations:v1", NO_DURATIONS, Durations);
}

export const formatClock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
};
