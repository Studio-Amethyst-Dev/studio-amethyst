import type { SoftwareLogEntry } from "@t3tools/contracts/software";

/** `YYYY-MM-DD HH:mm:ss` in the viewer's time zone. */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

/** The software name an executable or app path suggests. */
export function nameFromPath(path: string): string {
  const file =
    path
      .trim()
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? "";
  return file.replace(/\.(exe|app|bat|cmd|sh|appimage)$/i, "");
}

/** The catalogue name of a software's bridge, as the server spells it. */
export function bridgeSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/(-\d+)+$/, "");
  return slug === "obs" || slug === "obs64"
    ? "obs-studio"
    : slug === "soffice"
      ? "libreoffice"
      : slug;
}

/** Log entries as a text file: what happened, then everything the check saw. */
export function formatLogs(entries: ReadonlyArray<SoftwareLogEntry>): string {
  return entries
    .map((entry) => {
      const { details } = entry;
      return [
        `[${formatTimestamp(entry.at)}] ${entry.software} | ${entry.action} | ${entry.level}`,
        entry.message,
        ...(details
          ? [
              `checked path: ${details.checkedPath}`,
              ...(details.command === null ? [] : [`command: ${details.command}`]),
              ...(details.exitCode === null ? [] : [`exit code: ${details.exitCode}`]),
              ...(details.stdout ? [`stdout:\n${details.stdout}`] : []),
              ...(details.stderr ? [`stderr:\n${details.stderr}`] : []),
            ]
          : []),
      ].join("\n");
    })
    .join("\n\n");
}
