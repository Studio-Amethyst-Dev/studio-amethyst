import { setLocalStorageItem } from "../../hooks/useLocalStorage";
import * as Schema from "effect/Schema";

import { readStudioSettings } from "../claudeSettings/studioSettings";

const LAUNCHED_KEY = "t3code:studio-launched";

let launch: boolean | null = null;

/** True for the first load of this window; a reload is not a launch. */
export function isLaunch(): boolean {
  if (launch !== null) return launch;
  try {
    launch = window.sessionStorage.getItem(LAUNCHED_KEY) === null;
    window.sessionStorage.setItem(LAUNCHED_KEY, "1");
  } catch {
    launch = false;
  }
  return launch;
}

export function applyStartupInterface(): void {
  if (typeof window === "undefined" || !isLaunch()) return;
  const choice = readStudioSettings().startupInterface;
  if (choice === "last") return;
  try {
    setLocalStorageItem("t3code:sidebar-view", choice, Schema.String);
  } catch {
    // A full storage must not stop the app from starting.
  }
}
