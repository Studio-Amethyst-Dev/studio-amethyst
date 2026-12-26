import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { create } from "zustand";

interface HubState {
  readonly open: boolean;
  /** The account being signed in, or null for the cards. */
  readonly instanceId: ProviderInstanceId | null;
  /** Start the sign-in as soon as that account is ready, because the user asked to. */
  readonly start: boolean;
}

export const useAccountHubStore = create<HubState>(() => ({
  open: false,
  instanceId: null,
  start: false,
}));

export const openAccountHub = (instanceId: ProviderInstanceId | null = null, start = false) =>
  useAccountHubStore.setState({ open: true, instanceId, start });

export const closeAccountHub = () =>
  useAccountHubStore.setState({ open: false, instanceId: null, start: false });
