// Logs are written in English on purpose: they are pasted into bug reports.
/* oxlint-disable t3code/no-untranslated-copy */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

/** The incidents of this device, kept for the log center. */
const KEY = "t3code:studio-logs:v1";
const MAX_LOGS = 200;
/** Long enough that a deleted incident still on screen is not recorded again. */
const MAX_KNOWN = 500;

const Log = Schema.Struct({
  id: Schema.Number,
  at: Schema.Number,
  /** English on purpose: a log is made to be pasted into a bug report. */
  summary: Schema.String,
  fix: Schema.String,
  details: Schema.String,
  level: Schema.optional(Schema.Literals(["essential", "secondary"])),
});
export type LogLevel = "essential" | "secondary";
export type StudioLog = typeof Log.Type;

const Store = Schema.Struct({
  next: Schema.Number,
  seen: Schema.Number,
  logs: Schema.Array(Log),
  known: Schema.Array(Schema.String),
});
type Store = typeof Store.Type;
const EMPTY: Store = { next: 1, seen: 0, logs: [], known: [] };

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Store));
const listeners = new Set<() => void>();
let cached: { raw: string | null; store: Store } = { raw: null, store: EMPTY };

function read(): Store {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cached.store;
  }
  if (raw !== cached.raw) {
    cached = { raw, store: raw === null ? EMPTY : Option.getOrElse(decode(raw), () => EMPTY) };
  }
  return cached.store;
}

/** Never throws: it is called while something else is already failing. */
function write(store: Store) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    cached = { raw: cached.raw, store };
  }
  for (const listener of listeners) listener();
}

/** The connector and model on screen, added to what is recorded. */
let activeContext = "";
export function setLogContext(context: string) {
  activeContext = context;
}

export function addLog(entry: {
  readonly summary: string;
  readonly fix: string;
  readonly details: string;
  /** `secondary` is for diagnostics that block nothing. */
  readonly level?: LogLevel;
  /** An incident with a key already recorded is not recorded twice. */
  readonly key?: string;
}) {
  const store = read();
  if (entry.key !== undefined && store.known.includes(entry.key)) return;
  const at = Date.now();
  const details = [
    `Recorded: ${new Date(at).toISOString()}`,
    `Active connector/model: ${activeContext || "(none)"}`,
    entry.details,
  ].join("\n");
  write({
    ...store,
    next: store.next + 1,
    logs: [
      {
        id: store.next,
        at,
        summary: entry.summary,
        fix: entry.fix,
        details,
        level: entry.level ?? "essential",
      },
      ...store.logs,
    ].slice(0, MAX_LOGS),
    known: entry.key === undefined ? store.known : [entry.key, ...store.known].slice(0, MAX_KNOWN),
  });
}

export function removeLog(id: number) {
  const store = read();
  write({ ...store, logs: store.logs.filter((log) => log.id !== id) });
}

/** Older entries have no level: connector diagnostics among them blocked nothing. */
export const logLevel = (log: Pick<StudioLog, "level" | "details">): LogLevel =>
  log.level ?? (log.details.includes("Source: connector") ? "secondary" : "essential");

/** Every log, or only those of one level. */
export function clearLogs(level?: LogLevel) {
  const store = read();
  write({
    ...store,
    logs: level === undefined ? [] : store.logs.filter((log) => logLevel(log) !== level),
  });
}

export function markLogsSeen() {
  const store = read();
  if (store.seen !== store.next - 1) write({ ...store, seen: store.next - 1 });
}

const pad = (value: number) => String(value).padStart(2, "0");

/** `Log 1 26/12/2026 + 23 : 00`: the day and the hour it happened in. */
export function logName(log: Pick<StudioLog, "id" | "at">): string {
  const date = new Date(log.at);
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `Log ${log.id} ${day} + ${pad(date.getHours())} : 00`;
}

export const logFileName = (log: Pick<StudioLog, "id" | "at">) =>
  `${logName(log).replaceAll("/", "-").replaceAll(" : ", "h").replaceAll(" + ", "_").replaceAll(" ", "-")}.log`;

export const logText = (log: StudioLog) =>
  [
    logName(log),
    `Level: ${logLevel(log)}`,
    "",
    "== Explanation ==",
    log.summary,
    `How to fix: ${log.fix}`,
    "",
    "== Technical details ==",
    log.details,
  ].join("\n");

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useLogStore = () => useSyncExternalStore(subscribe, read, () => EMPTY);
