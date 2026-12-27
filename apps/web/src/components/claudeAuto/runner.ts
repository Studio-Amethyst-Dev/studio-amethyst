/** The decisions of the prompt queue and its watchdog, without React or the network. */

export const MAX_RETRIES = 3;
/** Left to the store to finish writing a reply before the next prompt goes. */
export const NEXT_DELAY_MS = 300;
/** A run still `waiting` has ended its turn but holds the thread until its checkpoint is taken. */
export const ACTIVE_RUN_STATUSES: ReadonlyArray<string> = [
  "preparing",
  "starting",
  "running",
  "waiting",
];
/** A sent prompt that never shows up as a run stops being waited for. */
export const SEND_TIMEOUT_MS = 60_000;

export interface Cause {
  readonly kind: "tool-loop" | "text-loop" | "stall" | "crash";
  /** The repeated call or text, or the silent seconds. */
  readonly detail: string;
}

export interface QueueItem {
  readonly id: string;
  readonly text: string;
  /** The account and model this prompt asked for; the thread's own when absent. */
  readonly selection?: { readonly instanceId: string; readonly model: string } | undefined;
}

export interface Failure {
  readonly cause: Cause;
  /** What the failed run was asked. */
  readonly prompt: string;
  readonly at: string;
}

export interface ThreadQueue {
  readonly items: ReadonlyArray<QueueItem>;
  /** The prompts this batch has sent, oldest first; the last one may still be running. */
  readonly history?: ReadonlyArray<QueueItem> | undefined;
  readonly paused: boolean;
  /** Retries already spent on the current task. */
  readonly attempts: number;
  readonly sent?: { readonly messageId: string; readonly at: number } | undefined;
  readonly interrupting?: { readonly runId: string; readonly cause: Cause } | undefined;
  /** A finished run already answered for, so it neither pauses nor retries again. */
  readonly ackRunId?: string | undefined;
  /** Set from the first prompt the queue sends until its last reply ends. */
  readonly batch?: boolean | undefined;
  /** The run seen at work under the watch, until it ends well or is given up. */
  readonly watched?: string | undefined;
  readonly failures: ReadonlyArray<Failure>;
}

export const EMPTY_QUEUE: ThreadQueue = {
  items: [],
  paused: false,
  attempts: 0,
  failures: [],
};

export interface RunState {
  readonly id: string;
  readonly userMessageId: string;
  readonly status: string;
}

export type Action =
  | { readonly type: "none" }
  | { readonly type: "interrupt"; readonly cause: Cause }
  | { readonly type: "retry"; readonly attempt: number; readonly cause: Cause }
  | { readonly type: "fail"; readonly cause: Cause }
  | { readonly type: "settle" }
  | { readonly type: "next"; readonly item: QueueItem }
  | { readonly type: "pause" };

const NONE: Action = { type: "none" };

export function decide(input: {
  readonly queue: ThreadQueue;
  readonly run: RunState | null;
  readonly active: boolean;
  readonly problem: Cause | null;
  /** A question, a quota or an already queued message holds the thread. */
  readonly waiting: boolean;
  /** Also restart runs the user started by hand. */
  readonly restartManual: boolean;
  readonly now: number;
  readonly maxRetries?: number;
}): Action {
  const { queue, run, problem } = input;
  const ours = queue.sent !== undefined && run?.userMessageId === queue.sent.messageId;
  if (queue.sent && !ours && input.now - queue.sent.at < SEND_TIMEOUT_MS) return NONE;

  if (input.active) {
    if (!run || !problem || queue.interrupting?.runId === run.id) return NONE;
    // A loop is evident; a silence in a run being watched by its author may just be long work.
    if (problem.kind === "stall" && !ours && !input.restartManual) return NONE;
    return { type: "interrupt", cause: problem };
  }

  if (run && queue.interrupting?.runId === run.id) {
    if (run.status === "completed") return next(queue, input.waiting);
    const { cause } = queue.interrupting;
    return queue.attempts < (input.maxRetries ?? MAX_RETRIES)
      ? { type: "retry", attempt: queue.attempts + 1, cause }
      : { type: "fail", cause };
  }
  if (run && queue.watched === run.id) {
    // A failed run crashed; a completed or stopped one only needs forgetting.
    if (run.status !== "failed") return { type: "settle" };
    if (input.waiting) return NONE;
    const cause: Cause = { kind: "crash", detail: "" };
    return queue.attempts < (input.maxRetries ?? MAX_RETRIES)
      ? { type: "retry", attempt: queue.attempts + 1, cause }
      : { type: "fail", cause };
  }
  if (input.waiting) return NONE;
  const stopped = run !== null && run.status !== "completed" && run.id !== queue.ackRunId;
  // A Stop or an error of the user's own never carries on into the queue.
  if (stopped && queue.items.length > 0 && !queue.paused) return { type: "pause" };
  return next(queue, false);
}

function next(queue: ThreadQueue, waiting: boolean): Action {
  const item = queue.items.find((entry) => entry.text.trim() !== "");
  return !waiting && !queue.paused && item ? { type: "next", item } : NONE;
}

/** The queue after an action; `messageId` is the message the action is about to send. */
export function applyAction(
  queue: ThreadQueue,
  action: Action,
  context: {
    readonly run: RunState | null;
    readonly messageId: string;
    readonly prompt: string;
    readonly now: number;
  },
): ThreadQueue {
  const sent = { messageId: context.messageId, at: context.now };
  switch (action.type) {
    case "none":
      return queue;
    case "interrupt":
      return context.run
        ? { ...queue, interrupting: { runId: context.run.id, cause: action.cause } }
        : queue;
    case "retry":
      return { ...queue, attempts: action.attempt, interrupting: undefined, sent };
    case "fail":
      return {
        ...queue,
        attempts: 0,
        interrupting: undefined,
        sent: undefined,
        watched: undefined,
        ackRunId: context.run?.id,
        failures: [
          ...queue.failures,
          { cause: action.cause, prompt: context.prompt, at: new Date(context.now).toISOString() },
        ].slice(-10),
      };
    case "settle":
      return { ...queue, watched: undefined, attempts: 0 };
    case "next":
      return {
        ...queue,
        items: queue.items.filter((entry) => entry.id !== action.item.id),
        attempts: 0,
        interrupting: undefined,
        sent,
        batch: true,
        history: [...(queue.batch ? (queue.history ?? []) : []), action.item].slice(-50),
      };
    case "pause":
      return { ...queue, paused: true, sent: undefined, ackRunId: context.run?.id };
  }
}

export interface WatchedItem {
  readonly type: string;
  readonly status: string;
  readonly text?: string | undefined;
  readonly toolName?: string | null | undefined;
  readonly input?: unknown;
  readonly output?: unknown;
}

const TOOL_TYPES = new Set(["command_execution", "dynamic_tool", "web_search", "file_search"]);
const REPEATS = 4;
const MIN_REPEATED_CHARS = 40;

const lastRepeated = (values: ReadonlyArray<string>): string | null => {
  const tail = values.slice(-REPEATS);
  return tail.length === REPEATS && tail.every((value) => value === tail[0]) ? tail[0]! : null;
};

/**
 * The same call with the same result, or the same paragraph, four times in a row. A repeated
 * call whose output changes, like polling a build, is progress.
 */
export function detectLoop(items: ReadonlyArray<WatchedItem>): Cause | null {
  const calls = items.filter((item) => TOOL_TYPES.has(item.type) && item.status === "completed");
  const call = lastRepeated(
    calls.map((item) => JSON.stringify([item.type, item.toolName, item.input, item.output])),
  );
  if (call !== null) {
    const item = calls.at(-1)!;
    return {
      kind: "tool-loop",
      detail: `${item.toolName ?? item.type}: ${String(JSON.stringify(item.input ?? "")).slice(0, 200)}`,
    };
  }
  const paragraphs = items
    .filter((item) => item.type === "reasoning" || item.type === "assistant_message")
    .flatMap((item) => (item.text ?? "").split(/\n\s*\n/))
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length >= MIN_REPEATED_CHARS);
  const paragraph = lastRepeated(paragraphs);
  return paragraph === null ? null : { kind: "text-loop", detail: paragraph.slice(0, 200) };
}

/** Work that is expected to be silent: a running command or tool, or a question to the user. */
const SILENT_TYPES = new Set([
  ...TOOL_TYPES,
  "file_change",
  "subagent",
  "compaction",
  "approval_request",
  "user_input_request",
]);

export function detectStall(input: {
  readonly items: ReadonlyArray<WatchedItem>;
  readonly silentMs: number;
  readonly thresholdMs: number;
  readonly held: boolean;
}): Cause | null {
  if (input.held || input.silentMs <= input.thresholdMs) return null;
  const busy = input.items.some(
    (item) =>
      SILENT_TYPES.has(item.type) && ["pending", "running", "waiting"].includes(item.status),
  );
  return busy ? null : { kind: "stall", detail: String(Math.round(input.silentMs / 1000)) };
}

const BLOCK = /^<watchdog attempt="(\d+\/\d+)">\n[\s\S]*?\n<\/watchdog>\n\n/;

export function parseWatchdog(text: string): { attempt: string | null; body: string } {
  const match = BLOCK.exec(text);
  return match
    ? { attempt: match[1]!, body: text.slice(match[0].length) }
    : { attempt: null, body: text };
}

/** The message a retry sends. It is read by the agent, so it stays English. */
export function retryMessage(attempt: number, cause: Cause, max = MAX_RETRIES): string {
  const what =
    cause.kind === "tool-loop"
      ? `You were interrupted for repeating the same call without progress: ${cause.detail}. Do not run it again with those arguments.`
      : cause.kind === "crash"
        ? "Your previous run ended with an error before the task was done."
        : cause.kind === "text-loop"
          ? `You were interrupted for repeating the same text: "${cause.detail}". Do not write it again.`
          : "You were interrupted after producing nothing for a long time. Work in smaller steps and avoid the last action if it cannot finish.";
  // oxlint-disable-next-line t3code/no-untranslated-copy -- agent prompt
  return `<watchdog attempt="${attempt}/${max}">\n${what}\n</watchdog>\n\nContinue the task from where it stopped, using a different approach.`;
}
