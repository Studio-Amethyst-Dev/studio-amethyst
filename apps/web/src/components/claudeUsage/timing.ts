import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

const Durations = Schema.Record(Schema.String, Schema.Number);
const NO_DURATIONS: typeof Durations.Type = {};

/** How long each model's replies took in the threads opened here, in milliseconds. */
export function useReplyDurations() {
  return useLocalStorage("t3code:reply-durations:v1", NO_DURATIONS, Durations);
}

export const formatClock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
};
