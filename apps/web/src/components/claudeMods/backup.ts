import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { exportConfig } from "../claudeSettings/config";
import { DATA_SCHEMA_KEY } from "../claudeSettings/migration";
import { CUSTOM_SOUND_KEY } from "../claudeSettings/sounds";
import { ALERT_KINDS, STUDIO_SETTINGS_KEY } from "../claudeSettings/studioSettings";
import { MODS_KEY } from "./mods";

const TRASH_KEY = "t3code:trash:v1";
const QUEUE_KEY = "t3code:auto-queue:v1";

/** Kept by the Studio besides what the settings export already carries. */
const MORE_KEYS = [
  MODS_KEY,
  DATA_SCHEMA_KEY,
  TRASH_KEY,
  "t3code:estimate-profiles:v1",
  "t3code:eta-calibration:v1",
  "t3code:quota-calibration:v1",
  "t3code:model-speeds:v1",
  "t3code:studio-duo:v1",
  "t3code:studio-tabs:v1",
  ...ALERT_KINDS.map((kind) => `${CUSTOM_SOUND_KEY}:${kind}`),
];

type DataStorage = Pick<Storage, "getItem" | "setItem">;

const Values = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));
const decodeValues = Schema.decodeUnknownOption(Values);
const encodeValues = Schema.encodeSync(Values);
const Json = Schema.fromJsonString(Schema.Unknown);
const decodeJson = Schema.decodeUnknownOption(Json);
const encodeJson = Schema.encodeSync(Json);
const Config = Schema.fromJsonString(
  Schema.Struct({ values: Schema.Record(Schema.String, Schema.String) }),
);
const decodeConfig = Schema.decodeUnknownOption(Config);

/** Every Studio value of this device, as one document. Queued prompts stay here. */
export function collectClientData(storage: DataStorage): string {
  const read = (key: string) => storage.getItem(key);
  const config = Option.getOrThrow(decodeConfig(exportConfig(read)));
  const more = MORE_KEYS.flatMap((key) => {
    const value = read(key);
    return value === null ? [] : [[key, value] as const];
  });
  return encodeValues({ ...config.values, ...Object.fromEntries(more) });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What is already here wins; only what is missing is taken from the other side. */
function fill(current: unknown, incoming: unknown): unknown {
  if (!isRecord(current) || !isRecord(incoming)) return current;
  const merged: Record<string, unknown> = { ...incoming };
  for (const [key, value] of Object.entries(current)) {
    merged[key] = Object.hasOwn(incoming, key) ? fill(value, incoming[key]) : value;
  }
  return merged;
}

/** Adds another install's Studio values to these without replacing any. Returns how many. */
export function mergeClientData(document: string, storage: DataStorage): number {
  const values = Option.getOrUndefined(decodeValues(document));
  if (!values) return 0;
  // An old trash erases what it lists, so it only comes back to an install never set up.
  const fresh = storage.getItem(STUDIO_SETTINGS_KEY) === null;
  const exported = exportedKeys(values);
  const known = new Set([...MORE_KEYS, ...Object.keys(exported)]);
  let changed = 0;
  for (const [key, raw] of Object.entries(values)) {
    // The export's own form: a queue from a file never brings prompts that would send.
    let value = exported[key] ?? raw;
    if (key === QUEUE_KEY) {
      const queue = Option.getOrUndefined(decodeJson(value));
      value = encodeJson({ queues: {}, ...(isRecord(queue) ? queue : {}) });
    }
    if (!known.has(key) || (key === TRASH_KEY && !fresh)) continue;
    const current = storage.getItem(key);
    let next = value;
    if (current !== null) {
      const here = Option.getOrUndefined(decodeJson(current));
      const there = Option.getOrUndefined(decodeJson(value));
      if (!isRecord(here) || !isRecord(there)) continue;
      next = encodeJson(fill(here, there));
    }
    if (next === current) continue;
    storage.setItem(key, next);
    changed += 1;
  }
  return changed;
}

/** The incoming keys the settings export knows: nothing else from a file is written. */
function exportedKeys(values: Readonly<Record<string, string>>): Record<string, string> {
  return Option.getOrThrow(decodeConfig(exportConfig((key) => values[key] ?? null))).values;
}
