import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { useEffect, useRef } from "react";

import { useAccountName } from "../claudeAccounts/names";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { useLogStore } from "../../studioLogs";
import { limitAlert, ringAlert } from "./alerts";
import { studioModule } from "./StudioErrorBoundary";

const SEEN_KEY = "t3code:studio-limit-seen:v1";

function readSeen(): Record<string, number> {
  try {
    return JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

/** Rings for limits reached or renewed, and for new incidents in the log center. */
function AlertWatcherModule() {
  const gt = useGT();
  const accountName = useAccountName();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const { next, logs } = useLogStore();
  const lastLog = useRef(next);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- alerts once per limit change and remembers it in localStorage
  useEffect(() => {
    const seen = readSeen();
    const entries = deriveProviderInstanceEntries(providers);
    for (const entry of entries) {
      for (const window of entry.snapshot.usageLimits?.windows ?? []) {
        const key = `${entry.instanceId}:${window.id}`;
        const kind = limitAlert(seen[key], window);
        seen[key] = window.usedPercent;
        if (kind === null) continue;
        const title = {
          sessionLimit: gt`Session limit reached`,
          sessionReset: gt`Session limit renewed`,
          weeklyLimit: gt`Weekly limit reached`,
          weeklyReset: gt`Weekly limit renewed`,
        }[kind as "sessionLimit" | "sessionReset" | "weeklyLimit" | "weeklyReset"];
        ringAlert(kind, { title, body: accountName(entry, entries) });
      }
    }
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Without storage a reload forgets what was seen; nothing else depends on it.
    }
  }, [providers, gt, accountName]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- alerts once when incidents are added to the log
  useEffect(() => {
    if (next <= lastLog.current) return;
    lastLog.current = next;
    const newest = logs[0];
    if (newest) ringAlert("error", { title: gt`A problem was detected`, body: newest.summary });
  }, [next, logs, gt]);

  return null;
}

export const AlertWatcher = studioModule("AlertWatcher", AlertWatcherModule, { floating: true });
