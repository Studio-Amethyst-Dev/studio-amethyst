import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

export const STUDIO_SETTINGS_KEY = "t3code:studio-settings:v1";

export const THEME_COLOR_KEYS = [
  "canvas",
  "sidebar",
  "card",
  "accent",
  "border",
  "text",
  "textMuted",
  "bubble",
] as const;
export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export const DEFAULT_THEME_COLORS: Readonly<Record<ThemeColorKey, string>> = {
  canvas: "#121118",
  sidebar: "#191722",
  card: "#191722",
  accent: "#8b5cf6",
  border: "#262136",
  text: "#ece9f5",
  textMuted: "#a9a0c2",
  bubble: "#191722",
};

export const SOUND_IDS = [
  "chime",
  "crystal",
  "beep",
  "alert",
  "chord",
  "discreet",
  "bell",
  "custom",
] as const;
export type SoundId = (typeof SOUND_IDS)[number];

export const ALERT_KINDS = [
  "done",
  "choice",
  "sessionLimit",
  "sessionReset",
  "weeklyLimit",
  "weeklyReset",
  "queueStart",
  "queueEnd",
  "error",
  "secondaryLog",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

const Alert = Schema.Struct({
  mode: Schema.Literals(["both", "sound", "notification", "off"]),
  /** `default` follows the general sound. */
  sound: Schema.Literals(["default", ...SOUND_IDS]),
  /** Time on screen of the notification; 0 stays until clicked. Log alerts only. */
  seconds: Schema.optional(Schema.Number),
});
export type AlertSetting = typeof Alert.Type;

const DEFAULT_ALERTS = {
  ...(Object.fromEntries(
    ALERT_KINDS.map((kind) => [kind, { mode: "both", sound: "default" }]),
  ) as Record<AlertKind, AlertSetting>),
  error: { mode: "both", sound: "default", seconds: 7 },
  secondaryLog: { mode: "off", sound: "default", seconds: 5 },
} satisfies Readonly<Record<AlertKind, AlertSetting>>;

const Fields = {
  /** `model` and `paid` both summarise with a text generator; `cloud` compacts locally. */
  compactionEngine: Schema.Literals(["native", "local", "model", "paid", "cloud"]),
  /** Which free API the `model` engine was set up for. */
  summarySource: Schema.Literals(["ollama", "openrouter", "gemini"]),
  /** Context size, in tokens, past which the saver compacts or restarts. */
  threshold: Schema.Number,
  keptTurns: Schema.Number,
  /** A text generator of the environment's settings, and one of its models. */
  summaryGenerator: Schema.String,
  summaryModel: Schema.String,
  sound: Schema.Literals(SOUND_IDS),
  alerts: Schema.Record(Schema.Literals(ALERT_KINDS), Alert),
  volume: Schema.Number,
  noticeSeconds: Schema.Number,
  noticePosition: Schema.Literals(["bottom-right", "bottom-left", "top-right"]),
  /** `t3` follows T3 Code's own notification setting. */
  systemNotifications: Schema.Literals(["t3", "background", "always", "off"]),
  recentEntries: Schema.Number,
  /** 0 shows every pinned entry. */
  pinnedVisible: Schema.Number,
  /** `split` gives pinned projects and pinned discussions a section each. */
  pinnedMode: Schema.Literals(["combined", "split"]),
  recentModels: Schema.Number,
  quoteChars: Schema.Number,
  slashMenu: Schema.Boolean,
  mentionMenu: Schema.Boolean,
  hashMenu: Schema.Boolean,
  maxRetries: Schema.Number,
  /** Off: deleting erases at once. */
  trashEnabled: Schema.Boolean,
  trashDays: Schema.Number,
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
  themeMode: Schema.Literals(["default", "custom"]),
  themeColors: Schema.Record(Schema.Literals(THEME_COLOR_KEYS), Schema.String),
  /** What the “when done” switch does, and how long after the last reply. */
  powerAction: Schema.Literals(["shutdown", "sleep"]),
  powerDelaySeconds: Schema.Number,
  /** Raised when a default changes and saved copies of the old one must follow. */
  revision: Schema.Number,
};

export const usesModelSummary = (engine: (typeof Fields)["compactionEngine"]["Type"]) =>
  engine === "model" || engine === "paid";

const Saved = Schema.Struct({
  ...(Object.fromEntries(
    Object.entries(Fields).map(([key, field]) => [key, Schema.optional(field)]),
  ) as { [Key in keyof typeof Fields]: Schema.optional<(typeof Fields)[Key]> }),
  // Settings saved before an alert existed must still load.
  alerts: Schema.optional(Schema.Record(Schema.String, Alert)),
});
const Full = Schema.Struct(Fields);
export type StudioSettings = typeof Full.Type;

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  compactionEngine: "native",
  summarySource: "ollama",
  alerts: DEFAULT_ALERTS,
  threshold: 80_000,
  keptTurns: 3,
  summaryGenerator: "",
  summaryModel: "",
  sound: "chime",
  volume: 1,
  noticeSeconds: 5,
  noticePosition: "bottom-right",
  systemNotifications: "background",
  recentEntries: 3,
  pinnedVisible: 0,
  pinnedMode: "combined",
  recentModels: 3,
  quoteChars: 2_000,
  slashMenu: true,
  mentionMenu: true,
  hashMenu: true,
  maxRetries: 3,
  trashEnabled: true,
  trashDays: 30,
  startupInterface: "last",
  startupScreen: "auto",
  startupModel: "last",
  fixedInstanceId: "",
  fixedModel: "",
  highlightColor: "#facc15",
  highlightSeconds: 3,
  themeMode: "default",
  themeColors: DEFAULT_THEME_COLORS,
  powerAction: "sleep",
  powerDelaySeconds: 0,
  revision: 2,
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
  trashDays: [1, 3650],
  highlightSeconds: [1, 15],
  powerDelaySeconds: [0, 86_400],
} as const;

const decodeRecord = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);
const decodeSaved = Schema.decodeUnknownOption(Saved);

/** Field by field: a value this version no longer accepts loses that one setting, not all. */
function decode(raw: string) {
  const record = Option.getOrUndefined(decodeRecord(raw));
  if (!record) return Option.none();
  return Option.some(
    Object.assign(
      {},
      ...Object.entries(record).map(([key, value]) =>
        Option.getOrUndefined(decodeSaved({ [key]: value })),
      ),
    ) as typeof Saved.Type,
  );
}

export function parseStudioSettings(raw: string | null): StudioSettings {
  const saved = raw === null ? Option.none() : decode(raw);
  const next = { ...DEFAULT_STUDIO_SETTINGS, ...Option.getOrUndefined(saved) } as StudioSettings;
  const clamped: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(STUDIO_RANGES)) {
    clamped[key] = Math.min(max, Math.max(min, next[key as keyof typeof STUDIO_RANGES]));
  }
  // An imported file may not put anything but a color into the stylesheet.
  const themeColors = Object.fromEntries(
    THEME_COLOR_KEYS.map((key) => {
      const color = next.themeColors[key];
      return [key, /^#[0-9a-f]{6}$/i.test(color ?? "") ? color : DEFAULT_THEME_COLORS[key]];
    }),
  ) as StudioSettings["themeColors"];
  const alerts = Object.fromEntries(
    ALERT_KINDS.map((kind) => [kind, { ...DEFAULT_ALERTS[kind], ...next.alerts[kind] }]),
  ) as StudioSettings["alerts"];
  // Error alerts stayed 10 s by default before revision 1, and every save copied that.
  const saw = Option.getOrUndefined(saved);
  const outdated = saw && saw.revision === undefined && alerts.error.seconds === 10;
  return {
    ...next,
    ...clamped,
    revision: 2,
    // `t3` was the default before revision 2, and T3 Code ships its notifications off.
    ...(saw && (saw.revision ?? 0) < 2 && saw.systemNotifications === "t3"
      ? { systemNotifications: "background" as const }
      : {}),
    themeColors,
    alerts: outdated ? { ...alerts, error: { ...alerts.error, seconds: 7 } } : alerts,
  };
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

export function subscribeStudioSettings(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useStudioSettings = () =>
  useSyncExternalStore(subscribeStudioSettings, readStudioSettings, () => DEFAULT_STUDIO_SETTINGS);
