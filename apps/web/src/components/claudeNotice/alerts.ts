import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";

import { playAlertTone } from "../../threadNotifications";
import { type AlertKind, readStudioSettings } from "../claudeSettings/studioSettings";
import { toastManager } from "../ui/toast";
import { isSoundOn } from "./store";

/** Sounds and shows one alert, as its line in the Studio settings asks. */
export function ringAlert(
  kind: AlertKind,
  text: { readonly title: string; readonly body: string },
  test = false,
): void {
  const { alerts, systemNotifications } = readStudioSettings();
  const { mode, seconds } = alerts[kind];
  if (mode === "off") return;
  if (mode !== "notification" && (test || isSoundOn())) playAlertTone(kind, test);
  if (mode === "sound") return;
  toastManager.add({
    type: kind === "error" ? "error" : kind.endsWith("Limit") ? "warning" : "info",
    title: text.title,
    description: text.body,
    ...(seconds === undefined ? {} : { timeout: seconds * 1000 }),
  });
  if (
    systemNotifications === "off" ||
    (systemNotifications !== "always" && !test && document.hasFocus()) ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return;
  }
  try {
    // The tag keeps one banner per kind of alert.
    const shown = new Notification(text.title, {
      body: text.body,
      silent: true,
      tag: `studio-${kind}`,
    });
    shown.addEventListener("click", () => window.focus());
  } catch {
    // Some browsers expose Notification but reject desktop presentation.
  }
}

type Window = Pick<ServerProviderUsageWindow, "kind" | "usedPercent">;

/** What a window's new percentage means since the last one seen. */
export function limitAlert(before: number | undefined, window: Window): AlertKind | null {
  if (before === undefined || (window.kind !== "session" && window.kind !== "weekly")) return null;
  const session = window.kind === "session";
  if (window.usedPercent >= 100) {
    return before >= 100 ? null : session ? "sessionLimit" : "weeklyLimit";
  }
  const renewed = before >= 100 || (before > 0 && window.usedPercent === 0);
  return renewed ? (session ? "sessionReset" : "weeklyReset") : null;
}
