import type { StudioSettings } from "../claudeSettings/studioSettings";

export interface MemoryState {
  /** claude-mem sends this machine's memory to a paid cmem.ai account. */
  readonly cloud: boolean;
  /** A compaction that costs nothing: the local digest, or a free or local model. */
  readonly local: boolean;
}

/** The provider's own /compact spends tokens, so it counts as neither. */
export const memoryState = (
  cloudSync: boolean,
  engine: StudioSettings["compactionEngine"],
): MemoryState => ({ cloud: cloudSync, local: engine !== "native" });

/** claude-mem's "Cloud Sync: off" notice only matters to who chose the paid Cloud Sync. */
export const hidesCloudSyncNotice = (
  message: string,
  cloudSync: boolean,
  engine: StudioSettings["compactionEngine"],
) => /cloud sync/i.test(message) && (engine !== "cloud" || cloudSync);
