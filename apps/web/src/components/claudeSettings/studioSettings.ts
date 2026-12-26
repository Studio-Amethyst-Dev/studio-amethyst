import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

export const STUDIO_SETTINGS_KEY = "t3code:studio-settings:v1";

const Fields = {
  compactionEngine: Schema.Literals(["native", "local", "model"]),
  /** Context size, in tokens, past which the saver compacts or restarts. */
  threshold: Schema.Number,
  keptTurns: Schema.Number,
  /** A text generator of the environment's settings, and one of its models. */
  summaryGenerator: Schema.String,
  summaryModel: Schema.String,
  sound: Schema.Literals(["chime", "crystal", "chord", "bell", "custom"]),
  volume: Schema.Number,
  noticeSeconds: Schema.Number,
  noticePosition: Schema.Literals(["bottom-right", "bottom-left", "top-right"]),
  /** `t3` follows T3 Code's own notification setting. */
  systemNotifications: Schema.Literals(["t3", "background", "always", "off"]),
  recentEntries: Schema.Number,
  /** 0 shows every pinned entry. */
  pinnedVisible: Schema.Number,
  recentModels: Schema.Number,
  quoteChars: Schema.Number,
  slashMenu: Schema.Boolean,
  mentionMenu: Schema.Boolean,
  hashMenu: Schema.Boolean,
  maxRetries: Schema.Number,
  /** `last` keeps whichever sidebar was in use. */
  startupInterface: Schema.Literals(["last", "studio", "t3"]),
  /** `auto` opens what T3 Code opens by itself. */
  startupScreen: Schema.Literals(["auto", "last", "new"]),
  startupModel: Schema.Literals(["last", "ask", "fixed"]),
  fixedInstanceId: Schema.String,
  fixedModel: Schema.String,
  /** The frame drawn around a feature opened from the guide. */
  highlightColor: Schema.String,
  highlightSeconds: Schema.Number,
};

const Saved = Schema.Struct(
  Object.fromEntries(
    Object.entries(Fields).map(([key, field]) => [key, Schema.optional(field)]),
  ) as { [Key in keyof typeof Fields]: Schema.optional<(typeof Fields)[Key]> },
);
const Full = Schema.Struct(Fields);
export type StudioSettings = typeof Full.Type;

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  compactionEngine: "native",
  threshold: 80_000,
  keptTurns: 3,
  summaryGenerator: "",
  summaryModel: "",
  sound: "chime",
  volume: 1,
  noticeSeconds: 5,
  noticePosition: "bottom-right",
  systemNotifications: "t3",
  recentEntries: 3,
  pinnedVisible: 0,
  recentModels: 3,
  quoteChars: 2_000,
  slashMenu: true,
  mentionMenu: true,
  hashMenu: true,
  maxRetries: 3,
  startupInterface: "last",
  startupScreen: "auto",
  startupModel: "last",
  fixedInstanceId: "",
  fixedModel: "",
  highlightColor: "#facc15",
  highlightSeconds: 3,
};

/** Numbers an imported file or an edited field may not push out of range. */
export const STUDIO_RANGES = {
  threshold: [10_000, 2_000_000],
  keptTurns: [1, 20],
  volume: [0, 1],
  noticeSeconds: [2, 30],
  recentEntries: [1, 15],
  pinnedVisible: [0, 100],
  recentModels: [1, 10],
  quoteChars: [200, 20_000],
  maxRetries: [1, 10],
  highlightSeconds: [1, 15],
} as const;

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Saved));

export function parseStudioSettings(raw: string | null): StudioSettings {
  const saved = raw === null ? Option.none() : decode(raw);
  const next = { ...DEFAULT_STUDIO_SETTINGS, ...Option.getOrUndefined(saved) } as StudioSettings;
  const clamped: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(STUDIO_RANGES)) {
    clamped[key] = Math.min(max, Math.max(min, next[key as keyof typeof STUDIO_RANGES]));
  }
  return { ...next, ...clamped };
}

const listeners = new Set<() => void>();
let cached: { raw: string | null; value: StudioSettings } | null = null;

export function readStudioSettings(): StudioSettings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STUDIO_SETTINGS_KEY);
  } catch {
    // Storage is unavailable: the defaults apply.
  }
  if (cached === null || cached.raw !== raw) cached = { raw, value: parseStudioSettings(raw) };
  return cached.value;
}

export function writeStudioSettings(patch: Partial<StudioSettings>): void {
  try {
    window.localStorage.setItem(
      STUDIO_SETTINGS_KEY,
      JSON.stringify({ ...readStudioSettings(), ...patch }),
    );
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useStudioSettings = () =>
  useSyncExternalStore(subscribe, readStudioSettings, () => DEFAULT_STUDIO_SETTINGS);
