/** The tabs of the central area: each one is a discussion, a draft or a project page. */
export interface TabTarget {
  readonly kind: "thread" | "draft" | "project" | "empty";
  /** "" for drafts and empty tabs. */
  readonly environmentId: string;
  readonly id: string;
}

export interface TabsState {
  readonly tabs: ReadonlyArray<{ readonly key: string; readonly target: TabTarget }>;
  readonly active: string;
}

export const EMPTY_TARGET: TabTarget = { kind: "empty", environmentId: "", id: "" };

export const sameTarget = (left: TabTarget, right: TabTarget) =>
  left.kind === right.kind && left.id === right.id && left.environmentId === right.environmentId;

/** What showing `target` does to the tabs: its own tab is selected, else the active one takes it. */
export function showTarget(state: TabsState, target: TabTarget, newKey: string): TabsState {
  const existing = state.tabs.find((tab) => sameTarget(tab.target, target));
  if (existing) {
    return {
      tabs: state.tabs.filter((tab) => tab.target.kind !== "empty"),
      active: existing.key,
    };
  }
  if (!state.tabs.some((tab) => tab.key === state.active)) {
    return { tabs: [...state.tabs, { key: newKey, target }], active: newKey };
  }
  return {
    tabs: state.tabs.map((tab) => (tab.key === state.active ? { ...tab, target } : tab)),
    active: state.active,
  };
}

/** Closing the active tab selects its neighbour. */
export function closeTab(state: TabsState, key: string): TabsState {
  const index = state.tabs.findIndex((tab) => tab.key === key);
  const tabs = state.tabs.filter((tab) => tab.key !== key);
  if (state.active !== key) return { tabs, active: state.active };
  return { tabs, active: tabs[Math.min(index, tabs.length - 1)]?.key ?? "" };
}
