import { useSyncExternalStore } from "react";

export const CLAUDE_SIDEBAR_STORAGE_KEY = "t3code:claude-sidebar:v1";
/** The most the Studio settings can ask to keep. */
export const MAX_RECENT_ENTRIES = 15;
export const UNNAMED_ENTRY_TITLE = "New";

/** `pinned` holds both kinds; the settings can split it into the two sections after it. */
export type SidebarSectionId =
  | "pinned"
  | "pinnedProjects"
  | "pinnedThreads"
  | "recent"
  | "mods"
  | "projects"
  | "threads"
  | "trash";
export type SidebarEntryKind = "project" | "thread" | "draft";

export const DEFAULT_SECTION_ORDER: readonly SidebarSectionId[] = [
  "pinned",
  "pinnedProjects",
  "pinnedThreads",
  "recent",
  "mods",
  "projects",
  "threads",
  "trash",
];

export interface SidebarLayoutState {
  readonly sections: readonly SidebarSectionId[];
  readonly projectOrder: readonly string[];
  readonly threadOrder: readonly string[];
  readonly pinnedProjects: readonly string[];
  readonly pinnedThreads: readonly string[];
  /** The order inside the pinned sections, apart from the one of projects and discussions. */
  readonly pinnedOrder: readonly string[];
  readonly customNames: Readonly<Record<string, string>>;
  readonly recentKeys: readonly string[];
}

export const DEFAULT_SIDEBAR_LAYOUT: SidebarLayoutState = {
  sections: DEFAULT_SECTION_ORDER,
  projectOrder: [],
  threadOrder: [],
  pinnedProjects: [],
  pinnedThreads: [],
  pinnedOrder: [],
  customNames: {},
  recentKeys: [],
};

const SECTION_SET: ReadonlySet<string> = new Set(DEFAULT_SECTION_ORDER);
const listeners = new Set<() => void>();
let cachedLayout: SidebarLayoutState | null = null;

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseSections(value: unknown): readonly SidebarSectionId[] {
  if (!isStringArray(value)) return DEFAULT_SECTION_ORDER;
  const valid = value.filter((item): item is SidebarSectionId => SECTION_SET.has(item));
  const unique = [...new Set(valid)];
  // A layout saved before a section existed: pinned ones join at the top, the others below.
  const missing = DEFAULT_SECTION_ORDER.filter((section) => !unique.includes(section));
  unique.unshift(...missing.filter((section) => section.startsWith("pinned")));
  // "mods" belongs above the projects it is drawn from, not below the trash.
  if (missing.includes("mods") && unique.includes("projects")) {
    unique.splice(unique.indexOf("projects"), 0, "mods");
  }
  unique.push(
    ...missing.filter((section) => !section.startsWith("pinned") && !unique.includes(section)),
  );
  return unique;
}

function parseCustomNames(value: unknown): Readonly<Record<string, string>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const names: Record<string, string> = {};
  for (const [key, name] of Object.entries(value)) {
    if (typeof name === "string" && name.trim().length > 0) names[key] = name;
  }
  return names;
}

export function parseSidebarLayout(raw: unknown): SidebarLayoutState {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return DEFAULT_SIDEBAR_LAYOUT;
  const record = raw as Record<string, unknown>;
  return {
    sections: parseSections(record.sections),
    projectOrder: isStringArray(record.projectOrder) ? [...new Set(record.projectOrder)] : [],
    threadOrder: isStringArray(record.threadOrder) ? [...new Set(record.threadOrder)] : [],
    pinnedProjects: isStringArray(record.pinnedProjects) ? [...new Set(record.pinnedProjects)] : [],
    pinnedThreads: isStringArray(record.pinnedThreads) ? [...new Set(record.pinnedThreads)] : [],
    pinnedOrder: isStringArray(record.pinnedOrder) ? [...new Set(record.pinnedOrder)] : [],
    customNames: parseCustomNames(record.customNames),
    recentKeys: isStringArray(record.recentKeys)
      ? [...new Set(record.recentKeys)].slice(0, MAX_RECENT_ENTRIES)
      : [],
  };
}

export function readSidebarLayout(): SidebarLayoutState {
  if (cachedLayout !== null) return cachedLayout;
  if (typeof window === "undefined") return DEFAULT_SIDEBAR_LAYOUT;
  try {
    const raw: unknown = JSON.parse(
      window.localStorage.getItem(CLAUDE_SIDEBAR_STORAGE_KEY) ?? "null",
    );
    cachedLayout = parseSidebarLayout(raw);
  } catch {
    cachedLayout = DEFAULT_SIDEBAR_LAYOUT;
  }
  return cachedLayout;
}

export function writeSidebarLayout(next: SidebarLayoutState): void {
  cachedLayout = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CLAUDE_SIDEBAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep the in-memory layout even when storage is unavailable.
    }
  }
  for (const listener of listeners) listener();
}

export function updateSidebarLayout(
  update: (current: SidebarLayoutState) => SidebarLayoutState,
): void {
  const current = readSidebarLayout();
  const next = update(current);
  if (next !== current) writeSidebarLayout(next);
}

export function subscribeSidebarLayout(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === CLAUDE_SIDEBAR_STORAGE_KEY || event.key === null) {
        cachedLayout = null;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(listener);
  };
}

export function moveItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

export function orderBySavedOrder<T extends { key: string }>(
  entries: readonly T[],
  savedOrder: readonly string[],
): readonly T[] {
  if (savedOrder.length === 0) return entries;
  const rank = new Map(savedOrder.map((key, index) => [key, index]));
  return [...entries].sort((left, right) => {
    const leftRank = rank.get(left.key) ?? Number.MAX_SAFE_INTEGER;
    const rightRank = rank.get(right.key) ?? Number.MAX_SAFE_INTEGER;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return 0;
  });
}

export function splitPinned<T extends { key: string }>(
  entries: readonly T[],
  pinnedKeys: readonly string[],
): { readonly pinned: readonly T[]; readonly unpinned: readonly T[] } {
  const pinnedSet = new Set(pinnedKeys);
  return {
    pinned: entries.filter((entry) => pinnedSet.has(entry.key)),
    unpinned: entries.filter((entry) => !pinnedSet.has(entry.key)),
  };
}

export function resolveDisplayName(
  key: string,
  serverTitle: string,
  layout: SidebarLayoutState,
): string {
  const saved = layout.customNames[key];
  if (saved !== undefined && saved.trim().length > 0) return saved.trim();
  return serverTitle.trim().length > 0 ? serverTitle.trim() : UNNAMED_ENTRY_TITLE;
}

/** The title a surface outside the sidebar shows, so a sidebar rename reads the same there. */
export function useSidebarName(key: string, serverTitle: string): string {
  const layout = useSyncExternalStore(subscribeSidebarLayout, readSidebarLayout, readSidebarLayout);
  return resolveDisplayName(key, serverTitle, layout);
}

/** Keeps a rename made elsewhere from being hidden by an older sidebar name. */
export function renameSidebarEntry(key: string, name: string): void {
  updateSidebarLayout((current) =>
    current.customNames[key] === undefined
      ? current
      : { ...current, customNames: { ...current.customNames, [key]: name } },
  );
}
