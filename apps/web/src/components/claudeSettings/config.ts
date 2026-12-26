import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { CUSTOM_SOUND_KEY } from "./sounds";
import { STUDIO_SETTINGS_KEY } from "./studioSettings";

const QUEUE_KEY = "t3code:auto-queue:v1";

/** Everything the Studio keeps on this device about how it looks and behaves. */
const KEYS = [
  STUDIO_SETTINGS_KEY,
  CUSTOM_SOUND_KEY,
  QUEUE_KEY,
  "t3code:claude-sidebar:v1",
  "t3code:sidebar-view",
  "t3code:token-saver:v1",
  "t3code:recent-models:v1",
  "t3code:budgets:v1",
  "t3code:completion-sound",
  "t3code:ui-language",
];

const File = Schema.fromJsonString(
  Schema.Struct({
    app: Schema.Literal("t3-studio"),
    values: Schema.Record(Schema.String, Schema.String),
  }),
);
const decodeFile = Schema.decodeUnknownOption(File);
const encodeFile = Schema.encodeSync(File);
const Json = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));
const decodeRecord = Schema.decodeUnknownOption(Json);
const encodeRecord = Schema.encodeSync(Json);

/** Only the watchdog travels: queued prompts belong to this device's discussions. */
function withoutQueues(raw: string): string | null {
  const store = Option.getOrUndefined(decodeRecord(raw));
  return store ? encodeRecord({ watchdog: store.watchdog }) : null;
}

export function exportConfig(read: (key: string) => string | null): string {
  const values = Object.fromEntries(
    KEYS.flatMap((key) => {
      const raw = read(key);
      const value = raw !== null && key === QUEUE_KEY ? withoutQueues(raw) : raw;
      return value === null ? [] : [[key, value]];
    }),
  );
  return encodeFile({ app: "t3-studio", values });
}

/** False when the file is not a Studio configuration. Unknown keys are ignored. */
export function importConfig(text: string, storage: Pick<Storage, "getItem" | "setItem">): boolean {
  const file = Option.getOrUndefined(decodeFile(text));
  if (!file) return false;
  for (const key of KEYS) {
    const value = file.values[key];
    if (value === undefined) continue;
    if (key !== QUEUE_KEY) {
      storage.setItem(key, value);
      continue;
    }
    const current = Option.getOrUndefined(decodeRecord(storage.getItem(key) ?? "{}")) ?? {};
    const watchdog = Option.getOrUndefined(decodeRecord(value))?.watchdog;
    storage.setItem(key, encodeRecord({ queues: {}, ...current, watchdog }));
  }
  return true;
}
