import { readLocalApi } from "./localApi";

/** Opens a web page in the system browser, from the desktop app and from a browser. */
export function openExternalLink(url: string): void {
  const api = readLocalApi();
  if (api) void api.shell.openExternal(url).catch(() => undefined);
  else window.open(url, "_blank", "noopener,noreferrer");
}
