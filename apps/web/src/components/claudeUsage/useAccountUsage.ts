import { useAtomValue } from "@effect/atom-react";
import type { UsageBucket } from "@t3tools/contracts/usage";
import { useSyncExternalStore } from "react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { primaryServerSettingsAtom } from "../../state/server";
import { useUsage } from "../../state/usage";
import { backendForDriver, recordedUnits } from "./engine";
import { type AccountBudget, accountSpend, budgetPeriod, usageKind, usageWindow } from "./budget";

const subscribeClock = (listener: () => void) => {
  const timer = window.setInterval(listener, 15_000);
  return () => window.clearInterval(timer);
};
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;

/** The home folder an account was given, without the parts that differ once resolved. */
function homeOf(config: unknown): string | null {
  const home = (config as { homePath?: unknown } | undefined)?.homePath;
  if (typeof home !== "string") return null;
  const trimmed = home.trim().replace(/^~/, "").replaceAll("\\", "/").replace(/\/+$/, "");
  return trimmed === "" ? null : trimmed.toLowerCase();
}

/** What one account used in its current period, as T3 Code recorded it. */
export function useAccountUsage(
  entry: ProviderInstanceEntry,
  entries: ReadonlyArray<ProviderInstanceEntry>,
  budget: AccountBudget,
  eurPerUsd: number,
) {
  const nowMs = useSyncExternalStore(subscribeClock, currentMinute, currentMinute);
  const period = budgetPeriod(budget, nowMs);
  const view = useUsage(usageWindow(period, nowMs));
  const settings = useAtomValue(primaryServerSettingsAtom);
  const kind = usageKind(entry.driverKind);

  const homeFor = (instanceId: string) =>
    homeOf(
      Object.entries(settings.providerInstances).find(([id]) => id === instanceId)?.[1]?.config,
    );
  const home = homeFor(entry.instanceId);
  const siblings = entries.filter(
    (other) => other.instanceId !== entry.instanceId && other.driverKind === entry.driverKind,
  );
  const otherHomes = siblings.flatMap((other) => homeFor(other.instanceId) ?? []);
  // Accounts are told apart by their folder; two that share one share these figures.
  const shared = siblings.some((other) => homeFor(other.instanceId) === home);
  const belongs = (sourcePath: string | undefined) => {
    const path = sourcePath?.replaceAll("\\", "/").toLowerCase();
    if (home !== null) {
      return path !== undefined && (path.includes(`${home}/`) || path.endsWith(home));
    }
    return path === undefined || !otherHomes.some((other) => path.includes(`${other}/`));
  };

  const buckets: UsageBucket[] = [];
  const counted = new Set<string>();
  for (const { summary } of view.selectedEnvironments) {
    if (!summary) continue;
    const fresh: string[] = [];
    for (const bucket of summary.buckets) {
      if (bucket.provider !== kind || !belongs(bucket.sourcePath)) continue;
      // Two environments can read the same folder; count it once.
      const key = `${bucket.sourcePath}:${bucket.day}:${bucket.hourStart}:${bucket.model}`;
      if (counted.has(key)) continue;
      fresh.push(key);
      buckets.push(bucket);
    }
    for (const key of fresh) counted.add(key);
  }

  return {
    measured: kind !== null,
    pending: view.isPending,
    needsAccess: view.selectedEnvironments.some((environment) =>
      environment.accessRequests.some((request) => request.instanceId === entry.instanceId),
    ),
    shared,
    period,
    ...accountSpend(buckets, eurPerUsd),
    units: recordedUnits(buckets, backendForDriver(entry.driverKind)),
    refresh: () => void view.refresh(),
  };
}
