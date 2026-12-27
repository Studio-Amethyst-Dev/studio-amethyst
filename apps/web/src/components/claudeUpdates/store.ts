import type { StudioUpdateStatus, StudioUpdateTarget } from "@t3tools/contracts/studio";
import { create } from "zustand";

interface UpdatesState {
  /** Null until GitHub and the checkout were looked at once. */
  readonly status: StudioUpdateStatus | null;
  readonly busy: boolean;
  /** Something was installed or restored and waits for a relaunch. */
  readonly installed: boolean;
  /** “Remind me next time”: no more pop-up until the app starts again. */
  readonly later: boolean;
  readonly panelOpen: boolean;
}

export const useUpdates = create<UpdatesState>(() => ({
  status: null,
  busy: false,
  installed: false,
  later: false,
  panelOpen: false,
}));
export const openUpdatesPanel = () => useUpdates.setState({ panelOpen: true });

export interface PendingUpdate {
  readonly target: StudioUpdateTarget;
  readonly version: string;
  readonly url: string;
}

/** What is published and not installed, whether or not the user chose to skip it. */
export const pendingUpdates = (status: StudioUpdateStatus | null): ReadonlyArray<PendingUpdate> =>
  (["studio", "t3"] as const).flatMap((target) => {
    const available = status?.[target].available;
    return available ? [{ target, ...available }] : [];
  });

const SKIPPED_KEY = "t3code:studio-skipped-updates:v1";
const skipName = (update: PendingUpdate) => `${update.target}@${update.version}`;

function skippedUpdates(): ReadonlyArray<string> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(SKIPPED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((entry) => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

/** “Do not update”: these versions no longer raise the pop-up. They still count in the badge. */
export function skipUpdates(updates: ReadonlyArray<PendingUpdate>) {
  try {
    window.localStorage.setItem(
      SKIPPED_KEY,
      JSON.stringify([...new Set([...skippedUpdates(), ...updates.map(skipName)])]),
    );
  } catch {
    // Without storage the pop-up comes back at the next start.
  }
  useUpdates.setState({ later: true });
}

export const worthAsking = (updates: ReadonlyArray<PendingUpdate>) => {
  const skipped = skippedUpdates();
  return updates.some((update) => !skipped.includes(skipName(update)));
};
