import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";

import { canShowSystemNotifications, showSystemNotification } from "../../systemNotifications";
import { badgeImage, playAlertTone } from "../../threadNotifications";
import { type AlertKind, readStudioSettings } from "../claudeSettings/studioSettings";
import { toastManager } from "../ui/toast";
import { isSoundOn } from "./store";

/** Sounds and shows one alert, as its line in the Studio settings asks. */
export function ringAlert(
  kind: AlertKind,
  text: {
    readonly title: string;
    readonly body: string;
    /** The button of both notifications; clicking the Windows one runs it too. */
    readonly action?: { readonly label: string; readonly run: () => void };
  },
  test = false,
): void {
  const { alerts, systemNotifications } = readStudioSettings();
  const { mode, seconds } = alerts[kind];
  if (mode === "off") return;
  if (mode !== "notification" && (test || isSoundOn())) playAlertTone(kind, test);
  if (mode === "sound") return;
  const { action } = text;
  const toastId: ReturnType<typeof toastManager.add> = toastManager.add({
    ...(action
      ? {
          actionProps: {
            children: action.label,
            onClick: () => {
              toastManager.close(toastId);
              action.run();
            },
          },
        }
      : {}),
    type: kind === "error" ? "error" : kind.endsWith("Limit") ? "warning" : "info",
    title: text.title,
    description: text.body,
    ...(seconds === undefined ? {} : { timeout: seconds * 1000 }),
  });
  if (
    systemNotifications === "off" ||
    (systemNotifications !== "always" && !test && document.hasFocus()) ||
    !canShowSystemNotifications()
  ) {
    return;
  }
  try {
    const badge = badgeImage("!");
    // The tag keeps one banner per kind of alert.
    const shown = showSystemNotification(text.title, {
      body: text.body,
      tag: `studio-${kind}`,
      ...(action ? { actionLabel: action.label } : {}),
      ...(badge === null ? {} : { badge }),
    });
    shown.addEventListener("click", () => {
      window.focus();
      action?.run();
    });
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
