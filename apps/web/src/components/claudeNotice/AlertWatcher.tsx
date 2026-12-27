import { useAtomValue } from "@effect/atom-react";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { useGT } from "gt-react";
import { useEffect, useRef } from "react";

import { useAccountName } from "../claudeAccounts/names";
import { openLogCenter } from "../claudeLogs/hub";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { primaryServerProvidersAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { logLevel, useLogStore } from "../../studioLogs";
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
  const environmentId = usePrimaryEnvironmentId();
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  /** The resets already answered by asking the provider for its new figures. */
  const refreshed = useRef(new Set<string>());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the provider for fresh limits once a window's reset time passes
  useEffect(() => {
    if (environmentId === null) return;
    let due = false;
    for (const provider of providers) {
      for (const window of provider.usageLimits?.windows ?? []) {
        if (!window.resetsAt || Date.parse(window.resetsAt) > Date.now()) continue;
        const key = `${provider.instanceId}:${window.id}:${window.resetsAt}`;
        if (refreshed.current.has(key)) continue;
        refreshed.current.add(key);
        due = true;
      }
    }
    if (!due) return;
    void refreshUsageLimits(
      environmentId,
      () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: true } }),
      false,
    );
  }, [providers, environmentId, refreshProviders]);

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
    const added = logs.filter((log) => log.id >= lastLog.current);
    lastLog.current = next;
    // One alert per batch: an essential incident speaks for the diagnostics beside it.
    const essential = added.find((log) => logLevel(log) === "essential");
    const newest = essential ?? added[0];
    if (!newest) return;
    ringAlert(essential ? "error" : "secondaryLog", {
      title: essential ? gt`A problem was detected` : gt`Diagnostic recorded`,
      body: newest.summary,
      action: { label: gt`View logs`, run: () => openLogCenter(newest.id) },
    });
  }, [next, logs, gt]);

  return null;
}

export const AlertWatcher = studioModule("AlertWatcher", AlertWatcherModule, { floating: true });
