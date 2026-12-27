import type { DesktopAppBranding } from "@t3tools/contracts/ipc";
import { STUDIO_VERSION_LABEL } from "@t3tools/contracts/studio";
import {
  formatAppDisplayName,
  resolveHostedAppChannelLabel,
  resolveWebAppStageLabel,
} from "./branding.logic";

function readInjectedDesktopAppBranding(): DesktopAppBranding | null {
  if (typeof window === "undefined") {
    return null;
  }

  return window.desktopBridge?.getAppBranding() ?? null;
}

const injectedDesktopAppBranding = readInjectedDesktopAppBranding();
const hostedAppChannel = import.meta.env.VITE_HOSTED_APP_CHANNEL?.trim().toLowerCase();

export const HOSTED_APP_CHANNEL =
  hostedAppChannel === "latest" || hostedAppChannel === "nightly" ? hostedAppChannel : null;
export const HOSTED_APP_CHANNEL_LABEL = resolveHostedAppChannelLabel(HOSTED_APP_CHANNEL);
export const APP_BASE_NAME = injectedDesktopAppBranding?.baseName ?? "T3 Code";
/** This fork's name, for window and tab titles. */
export const STUDIO_APP_NAME = `${APP_BASE_NAME} Studio Amethyst`;
export const APP_STAGE_LABEL =
  injectedDesktopAppBranding?.stageLabel ??
  resolveWebAppStageLabel({
    hostedAppChannel: HOSTED_APP_CHANNEL,
    development: import.meta.env.DEV,
  });
export const APP_DISPLAY_NAME = formatAppDisplayName({
  baseName: STUDIO_APP_NAME,
  // The Studio is in alpha; T3 Code's own channel label stays where the app relies on it.
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel name
  stageLabel: APP_STAGE_LABEL === "Beta" ? "Alpha" : APP_STAGE_LABEL,
});
export const APP_VERSION = import.meta.env.APP_VERSION || "0.0.0";
/** The Studio Amethyst release, as the guide names it. Raise it with each changelog entry. */
export const STUDIO_VERSION = STUDIO_VERSION_LABEL;
export const STUDIO_GITHUB_URL = "https://github.com/Studio-Amethyst-Dev/studio-amethyst";
export const DESKTOP_DOWNLOAD_URL = "https://t3.codes/download";
// Redirects to the App Store or Google Play to match the phone that opens it.
export const MOBILE_APP_URL = "https://t3.codes/mobile";
