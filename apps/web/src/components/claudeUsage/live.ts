import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { useSyncExternalStore } from "react";

/** What the replies of this window session added to an account, ahead of the provider's figures. */
export interface LiveUsage {
  readonly startMs: number;
  /** Each limit window as it stood before the first of these replies. */
  readonly start: Readonly<Record<string, { percent: number; resetsAt: string | undefined }>>;
  readonly runs: Readonly<Record<string, number>>;
}

let accounts: Readonly<Record<string, LiveUsage>> = {};
const listeners = new Set<() => void>();

export function addLiveUsage(input: {
  readonly instanceId: string;
  readonly runId: string;
  readonly tokens: number;
  readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
}): void {
  const current = accounts[input.instanceId];
  if (current?.runs[input.runId] === input.tokens) return;
  // A window that reset since starts counting again.
  const reset = input.windows.some((window) => {
    const known = current?.start[window.id];
    return known !== undefined && known.resetsAt !== window.resetsAt;
  });
  const kept = reset ? undefined : current;
  accounts = {
    ...accounts,
    [input.instanceId]: {
      startMs: kept?.startMs ?? Date.now(),
      start:
        kept?.start ??
        Object.fromEntries(
          input.windows.map((window) => [
            window.id,
            { percent: window.usedPercent, resetsAt: window.resetsAt },
          ]),
        ),
      runs: { ...kept?.runs, [input.runId]: input.tokens },
    },
  };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useLiveUsage = (instanceId: string) =>
  useSyncExternalStore(
    subscribe,
    () => accounts[instanceId],
    () => undefined,
  );
