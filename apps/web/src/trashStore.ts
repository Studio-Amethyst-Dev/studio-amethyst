import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { useSyncExternalStore } from "react";

/** "Recently deleted": entries hidden on this device until they are restored or erased. */
const TRASH_KEY = "t3code:trash:v1";
export const DAY_MS = 86_400_000;

const Item = Schema.Struct({
  /** `thread:<environment>:<id>`, `project:<environment>:<id>` or `draft:<id>`. */
  key: Schema.String,
  title: Schema.String,
  deletedAt: Schema.Number,
});
export type TrashItem = typeof Item.Type;
export type TrashTarget = Pick<TrashItem, "key" | "title">;

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Item)));
const EMPTY: ReadonlyArray<TrashItem> = [];
const listeners = new Set<() => void>();
let cached: { raw: string | null; items: ReadonlyArray<TrashItem>; keys: ReadonlySet<string> } = {
  raw: null,
  items: EMPTY,
  keys: new Set(),
};

function read() {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TRASH_KEY);
  } catch {
    // Storage is unavailable: nothing is in the trash.
  }
  if (raw !== cached.raw) {
    const items = raw === null ? EMPTY : Option.getOrElse(decode(raw), () => EMPTY);
    cached = { raw, items, keys: new Set(items.map((item) => item.key)) };
  }
  return cached;
}

export const readTrash = () => read().items;

function write(items: ReadonlyArray<TrashItem>) {
  try {
    window.localStorage.setItem(TRASH_KEY, JSON.stringify(items));
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

export function addToTrash(targets: ReadonlyArray<TrashTarget>) {
  const added = new Set(targets.map((target) => target.key));
  const deletedAt = Date.now();
  write([
    ...targets.map(({ key, title }) => ({ key, title, deletedAt })),
    ...readTrash().filter((item) => !added.has(item.key)),
  ]);
}

export function removeFromTrash(keys: ReadonlyArray<string>) {
  const gone = new Set(keys);
  write(readTrash().filter((item) => !gone.has(item.key)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useTrash = () => useSyncExternalStore(subscribe, readTrash, () => EMPTY);
export const useTrashedKeys = () =>
  useSyncExternalStore(
    subscribe,
    () => read().keys,
    () => cached.keys,
  );

/** What a delete click does is decided by the one mounted coordinator, not by each row. */
let handler: ((targets: ReadonlyArray<TrashTarget>) => void) | null = null;
export function setDeleteHandler(next: typeof handler) {
  handler = next;
}
export const requestDelete = (targets: ReadonlyArray<TrashTarget>) => handler?.(targets);
