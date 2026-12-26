import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

/** The machine and project the Cloud Sync window connects; null while it is closed. */
export const useCloudSyncStore = create<{
  readonly target: { readonly environmentId: EnvironmentId; readonly cwd: string } | null;
}>(() => ({ target: null }));
