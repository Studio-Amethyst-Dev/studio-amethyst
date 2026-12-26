import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { useGT } from "gt-react";

import type { ProviderInstanceEntry } from "../../providerInstances";

/** The name the user gave the account; null when it still goes by its connector's. */
export function customAccountName(entry: ProviderInstanceEntry): string | null {
  const name = entry.snapshot.displayName?.trim();
  return name && name !== PROVIDER_DISPLAY_NAMES[entry.driverKind] ? name : null;
}

/** Its place among the connector's accounts: the built-in one first, then as added. */
export function accountNumber(
  entry: ProviderInstanceEntry,
  entries: ReadonlyArray<ProviderInstanceEntry>,
): number {
  const accounts = entries
    .filter(
      (other) =>
        other.driverKind === entry.driverKind &&
        (other.enabled || other.instanceId === entry.instanceId),
    )
    .sort((left, right) => Number(right.isDefault) - Number(left.isDefault));
  return accounts.findIndex((other) => other.instanceId === entry.instanceId) + 1 || 1;
}

/** What an account is called everywhere in the Studio. */
export function useAccountName() {
  const gt = useGT();
  return (entry: ProviderInstanceEntry, entries: ReadonlyArray<ProviderInstanceEntry>) =>
    customAccountName(entry) ?? gt`Account ${{ number: accountNumber(entry, entries) }}`;
}
