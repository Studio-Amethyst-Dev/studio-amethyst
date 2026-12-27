// Reports are written in English on purpose: they are read by the maintainers on GitHub.
import { logLevel, logText, type StudioLog } from "../../studioLogs";

const REPORT_EMAIL = "Studio.amethyst.dev@gmail.com";
const ISSUES = "https://github.com/Studio-Amethyst-Dev/studio-amethyst/issues/new";
/** GitHub and mail apps refuse much longer addresses. */
const MAX_URL = 7000;
const MAX_MAIL = 1800;
const MAX_LOGS = 15;

const SECRETS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:sk|rk|pk)-[\w-]{8,}/g, "<key>"],
  [/\bAIza[\w-]{20,}/g, "<key>"],
  [/\b(?:gh[opsur]_|github_pat_|xox[abposr]-|hf_|AKIA)[\w-]{10,}/g, "<key>"],
  [/\beyJ[\w-]{6,}\.[\w-]+\.[\w-]+/g, "<token>"],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, "$1 <token>"],
  // `API_KEY=…`, `"token": "…"`, `?access_token=…`, `password: …`
  [
    /([\w-]*(?:key|token|secret|password|passwd|authorization|cookie)[\w-]*["']?\s*[=:]\s*["']?)(?!<)[^\s"'&,;}]{6,}/gi,
    "$1<hidden>",
  ],
  [/(\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1<user>@"],
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, "<email>"],
  // Windows (also with doubled or forward slashes), macOS and Linux home folders.
  [/([A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))[^\\/"'\n:]+/g, "$1<user>"],
  [/(\/(?:home|Users)\/)(?!<)[^/\s"':]+/g, "$1<user>"],
  // A discussion's title is the user's own words.
  [/(session of )"[^\n]*"/g, '$1"<discussion>"'],
];

/** Removes keys, tokens, addresses and user names. */
export const anonymize = (text: string) =>
  SECRETS.reduce((result, [pattern, put]) => result.replace(pattern, put), text);

export const essentialLogs = (logs: ReadonlyArray<StudioLog>) =>
  logs.filter((log) => logLevel(log) === "essential");

const logBlock = (logs: ReadonlyArray<StudioLog>) =>
  logs.length === 0
    ? ""
    : `\n\n## Essential logs (anonymized)\n\n\`\`\`\n${anonymize(
        logs.slice(0, MAX_LOGS).map(logText).join("\n\n---\n\n"),
      )}\n\`\`\``;

export function bugReport(input: {
  readonly description: string;
  readonly version: string;
  readonly system: string;
  readonly logs: ReadonlyArray<StudioLog>;
  readonly screenshots: number;
}): string {
  return [
    `## Problem\n\n${input.description.trim()}`,
    `\n\n## Environment\n\n- Studio Amethyst: Alpha ${input.version}\n- System: ${input.system}`,
    input.screenshots > 0
      ? `\n\n## Screenshots (${input.screenshots})\n\n<!-- Paste them here with Ctrl+V -->`
      : "",
    logBlock(input.logs),
  ].join("");
}

export const featureRequest = (input: { readonly description: string; readonly why: string }) =>
  `## Idea\n\n${input.description.trim()}\n\n## Why it would be useful\n\n${input.why.trim()}`;

const CUT = "\n\n(Cut here: paste the full report, copied to the clipboard.)";

/** A lone half of a surrogate pair, such as a cut leaves, cannot be encoded. */
const wellFormed = (text: string) => text.replace(/\p{Surrogate}/gu, "\uFFFD");

/** Longest start of `body` whose encoded form fits. */
function fit(body: string, room: number): { readonly text: string; readonly cut: boolean } {
  if (encodeURIComponent(wellFormed(body)).length <= room)
    return { text: wellFormed(body), cut: false };
  let length = Math.min(body.length, room);
  const at = () => `${wellFormed(body.slice(0, length))}${CUT}`;
  while (length > 0 && encodeURIComponent(at()).length > room) length -= 100;
  return { text: at(), cut: true };
}

export function issueUrl(label: "bug" | "enhancement", title: string, body: string) {
  const start = `${ISSUES}?labels=${label}&title=${encodeURIComponent(wellFormed(title.trim()))}&body=`;
  const fitted = fit(body, MAX_URL - start.length);
  return { url: `${start}${encodeURIComponent(fitted.text)}`, cut: fitted.cut };
}

export function mailUrl(title: string, body: string) {
  const start = `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(wellFormed(title.trim()))}&body=`;
  const fitted = fit(body, MAX_MAIL - start.length);
  return { url: `${start}${encodeURIComponent(fitted.text)}`, cut: fitted.cut };
}
