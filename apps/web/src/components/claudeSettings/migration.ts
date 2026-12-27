import { STUDIO_SETTINGS_KEY } from "./studioSettings";

export const DATA_SCHEMA_VERSION = 2;
export const DATA_SCHEMA_KEY = "t3code:studio-schema";

type DataStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * One step per version, each turning the previous data into its own. Version 2 changes no shape:
 * it is the first one recorded.
 */
const STEPS: Readonly<Record<number, (storage: DataStorage) => void>> = {};

/** Brings data kept by an older version up to this one, after putting the settings aside. */
export function migrateStudioData(storage?: DataStorage): void {
  try {
    const data = storage ?? window.localStorage;
    const from = Number(data.getItem(DATA_SCHEMA_KEY) ?? 1);
    // Data from a newer version is left exactly as it is.
    if (from >= DATA_SCHEMA_VERSION) return;
    const settings = data.getItem(STUDIO_SETTINGS_KEY);
    if (settings !== null) data.setItem(`${STUDIO_SETTINGS_KEY}:before-v${from + 1}`, settings);
    for (let version = from + 1; version <= DATA_SCHEMA_VERSION; version += 1) {
      STEPS[version]?.(data);
    }
    data.setItem(DATA_SCHEMA_KEY, String(DATA_SCHEMA_VERSION));
  } catch {
    // Storage is unavailable or full: the data stays as it was and is tried again next launch.
  }
}
