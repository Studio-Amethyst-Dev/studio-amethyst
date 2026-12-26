import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";
import { readStudioSettings, type StudioSettings } from "../claudeSettings/studioSettings";

export const SAVER_STORAGE_KEY = "t3code:token-saver:v1";

const Settings = Schema.Struct({
  enabled: Schema.Boolean,
  compaction: Schema.Boolean,
  window: Schema.Boolean,
  routing: Schema.Boolean,
  /** Context size, in tokens, past which compaction or a fresh window applies. */
  threshold: Schema.Number,
  keptMessages: Schema.Number,
  /** `instanceId model` of the model side tasks are delegated to. */
  routingModel: Schema.optional(Schema.String),
});
export type SaverSettings = typeof Settings.Type;

export const DEFAULT_SAVER: SaverSettings = {
  enabled: false,
  compaction: true,
  window: false,
  routing: false,
  threshold: 80_000,
  keptMessages: 6,
};

const Store = Schema.Struct({
  projects: Schema.Record(Schema.String, Settings),
  threads: Schema.Record(Schema.String, Settings),
  /** Tokens measured or estimated as removed from each thread's context. */
  saved: Schema.Record(Schema.String, Schema.Number),
  /** The same, by the id of the message whose sending saved them. */
  savedByMessage: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
});
export type SaverStore = typeof Store.Type;

const EMPTY: SaverStore = { projects: {}, threads: {}, saved: {} };

export interface SaverScope {
  readonly projectKey: string | null;
  /** Null for a draft, which writes to its project. */
  readonly threadKey: string | null;
}

/** A thread's own choice wins over its project's. */
export function resolveSaver(store: SaverStore, scope: SaverScope): SaverSettings {
  return (
    (scope.threadKey === null ? undefined : store.threads[scope.threadKey]) ??
    (scope.projectKey === null ? undefined : store.projects[scope.projectKey]) ??
    DEFAULT_SAVER
  );
}

/** The threshold and the turns kept are one choice for every thread, set in the Studio settings. */
export function effectiveSaver(
  store: SaverStore,
  scope: SaverScope,
  studio: StudioSettings = readStudioSettings(),
): SaverSettings {
  return {
    ...resolveSaver(store, scope),
    threshold: studio.threshold,
    keptMessages: studio.keptTurns * 2,
  };
}

export function writeSaver(
  store: SaverStore,
  scope: SaverScope,
  patch: Partial<SaverSettings>,
): SaverStore {
  const next = { ...resolveSaver(store, scope), ...patch };
  if (scope.threadKey !== null) {
    return { ...store, threads: { ...store.threads, [scope.threadKey]: next } };
  }
  if (scope.projectKey === null) return store;
  return { ...store, projects: { ...store.projects, [scope.projectKey]: next } };
}

/** Makes a thread's settings the project's, and the thread follow the project again. */
export function applyToProject(store: SaverStore, scope: SaverScope): SaverStore {
  if (scope.projectKey === null) return store;
  const settings = resolveSaver(store, scope);
  const threads = { ...store.threads };
  if (scope.threadKey !== null) delete threads[scope.threadKey];
  return { ...store, threads, projects: { ...store.projects, [scope.projectKey]: settings } };
}

export function readSaverStore(): SaverStore {
  try {
    return getLocalStorageItem(SAVER_STORAGE_KEY, Store) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}

export function addSavedTokens(threadKey: string, tokens: number, messageId?: string): void {
  if (tokens <= 0) return;
  const store = readSaverStore();
  try {
    setLocalStorageItem(
      SAVER_STORAGE_KEY,
      {
        ...store,
        saved: { ...store.saved, [threadKey]: (store.saved[threadKey] ?? 0) + Math.round(tokens) },
        ...(messageId === undefined
          ? {}
          : {
              savedByMessage: {
                // The oldest entries go first, so the store cannot grow without end.
                ...Object.fromEntries(Object.entries(store.savedByMessage ?? {}).slice(-500)),
                [messageId]: Math.round(tokens),
              },
            }),
      },
      Store,
    );
  } catch {
    // The counter is informative; a full storage must not stop a send.
  }
}

export function useSaverStore() {
  return useLocalStorage(SAVER_STORAGE_KEY, EMPTY, Store);
}

const BLOCK = /^<token_saver>\n[\s\S]*?\n<\/token_saver>\n\n/;

/** What the sent bubble shows: the message without the saver's block. */
export const stripSaverBlock = (text: string) => text.replace(BLOCK, "");

export const saverBlock = (body: string) => `<token_saver>\n${body}\n</token_saver>\n\n`;

export function routingInstruction(routingModel: string): string {
  const [instanceId, ...model] = routingModel.split(" ");
  // oxlint-disable-next-line t3code/no-untranslated-copy -- agent prompt
  return `To save tokens, delegate file searches, large reads and summaries to a subagent with the delegate_task tool (provider instance "${instanceId}", model "${model.join(" ")}"), and keep only its conclusion. If that tool or model is unavailable, continue yourself.`;
}

const MAX_MEMORY_CHARS_PER_MESSAGE = 1_500;

/** What a fresh window carries over: the last messages and the files changed so far. */
export function memoryBlock(
  messages: ReadonlyArray<{ readonly role: string; readonly text: string }>,
  changedFiles: ReadonlyArray<string>,
  kept: number,
): string {
  const recent = messages
    .filter((message) => message.text.trim() !== "")
    .slice(-Math.max(1, kept))
    .map((message) => {
      const text = stripSaverBlock(message.text);
      const cut =
        text.length > MAX_MEMORY_CHARS_PER_MESSAGE
          ? `${text.slice(0, MAX_MEMORY_CHARS_PER_MESSAGE)} [truncated]`
          : text;
      return `${message.role === "user" ? "User" : "Assistant"}: ${cut}`;
    });
  const files = [...new Set(changedFiles)].slice(-40);
  return [
    "This conversation was restarted with a short window to save tokens. Earlier messages are not available to you. Ask if you need something from them.",
    ...(files.length === 0 ? [] : [`Files changed so far: ${files.join(", ")}`]),
    "Most recent messages:",
    ...recent,
  ].join("\n\n");
}

/**
 * Whether to compact now. After a compaction the context must have grown again, so one that
 * could not get under the threshold does not repeat on every turn.
 */
export function shouldCompact(
  settings: SaverSettings,
  usedTokens: number,
  lastCompactedTo: number | undefined,
): boolean {
  // The window replaces the conversation instead, so the two never both apply.
  if (!settings.enabled || !settings.compaction || settings.window) return false;
  return usedTokens > settings.threshold && usedTokens > (lastCompactedTo ?? 0) * 1.3;
}

export const shouldStartFreshWindow = (settings: SaverSettings, usedTokens: number) =>
  settings.enabled && settings.window && usedTokens > settings.threshold;

const CHEAP = /haiku|mini|flash|lite|free|small|nano|llama|qwen/i;

/** A model that looks inexpensive, for delegated side tasks. */
export function cheapModel(
  options: ReadonlyArray<{ readonly instanceId: string; readonly model: string }>,
): string | undefined {
  const found = options.find((option) => CHEAP.test(option.model));
  return found ? `${found.instanceId} ${found.model}` : undefined;
}
