import { stripSaverBlock } from "./saver";

/** Compaction without any model call: what matters is picked out of the history itself. */

export interface DigestMessage {
  readonly role: string;
  readonly text: string;
}

export interface DigestItem {
  readonly type: string;
  readonly status: string;
  readonly title?: string | null | undefined;
  readonly fileName?: string | undefined;
  readonly input?: unknown;
  /** A provider failure object on error items. */
  readonly failure?: unknown;
}

const REQUEST_CHARS = 400;
const MAX_REQUESTS = 40;
const ERROR_CHARS = 300;
const MAX_ERRORS = 15;
const MAX_FILES = 60;
const SOURCE_CHARS_PER_MESSAGE = 2_000;

const cut = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)} [truncated]` : text;

const clean = (messages: ReadonlyArray<DigestMessage>) =>
  messages
    .map((message) => ({ role: message.role, text: stripSaverBlock(message.text).trim() }))
    .filter((message) => message.text !== "");

const line = (message: DigestMessage, max?: number) =>
  `${message.role === "user" ? "User" : "Assistant"}: ${max ? cut(message.text, max) : message.text}`;

/** The last `keptTurns` user turns, and everything before them. */
export function splitTurns(messages: ReadonlyArray<DigestMessage>, keptTurns: number) {
  const all = clean(messages);
  const starts = all.flatMap((message, index) => (message.role === "user" ? [index] : []));
  const from = starts.at(-Math.max(1, keptTurns)) ?? 0;
  return { older: all.slice(0, from), recent: all.slice(from) };
}

/** The older exchanges as text for a model to summarize. */
export function summarySource(
  messages: ReadonlyArray<DigestMessage>,
  keptTurns: number,
  maxChars: number,
): string {
  return splitTurns(messages, keptTurns)
    .older.map((message) => line(message, SOURCE_CHARS_PER_MESSAGE))
    .join("\n\n")
    .slice(-maxChars);
}

/**
 * The older history reduced to the user's requests, the files changed and the errors, or to a
 * model's summary when there is one, then the recent turns in full.
 */
export function compactDigest(input: {
  readonly messages: ReadonlyArray<DigestMessage>;
  readonly items: ReadonlyArray<DigestItem>;
  readonly keptTurns: number;
  readonly summary?: string | undefined;
}): string {
  const { older, recent } = splitTurns(input.messages, input.keptTurns);
  const requests = older
    .filter((message) => message.role === "user")
    .slice(-MAX_REQUESTS)
    .map((message) => `- ${cut(message.text, REQUEST_CHARS)}`);
  const files = [
    ...new Set(
      input.items.flatMap((item) =>
        item.type === "file_change" && item.fileName ? [item.fileName] : [],
      ),
    ),
  ].slice(-MAX_FILES);
  const errors = input.items
    .filter((item) => item.type === "error" || item.status === "failed")
    .slice(-MAX_ERRORS)
    .map((item) => {
      const failure = item.failure;
      const message =
        typeof failure === "object" && failure !== null && "message" in failure
          ? failure.message
          : failure;
      const what =
        (typeof message === "string" ? message : null) ??
        item.title ??
        (typeof item.input === "string" ? item.input : item.type);
      return `- ${cut(what, ERROR_CHARS)}`;
    });
  return [
    "This conversation was compacted to save tokens. Earlier messages are not available to you. Ask if you need something from them.",
    ...(input.summary ? [`Summary of the earlier work:\n${input.summary}`] : []),
    ...(!input.summary && requests.length > 0
      ? [`Earlier requests from the user:\n${requests.join("\n")}`]
      : []),
    ...(files.length === 0 ? [] : [`Files changed so far: ${files.join(", ")}`]),
    ...(errors.length === 0 ? [] : [`Errors met:\n${errors.join("\n")}`]),
    "Recent turns, in full:",
    ...recent.map((message) => line(message)),
  ].join("\n\n");
}
