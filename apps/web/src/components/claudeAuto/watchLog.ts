// Logs are written in English on purpose: they are pasted into bug reports.
/* oxlint-disable t3code/no-untranslated-copy */
import { addLog } from "../../studioLogs";
import type { Action, Cause } from "./runner";

const WHY: Record<Cause["kind"], string> = {
  "tool-loop": "it repeated the same call",
  "text-loop": "it repeated the same text",
  stall: "it stopped making progress",
  crash: "it ended with an error",
};

/** A restart is a diagnostic; only giving up is an essential incident. */
export function logRestart(
  action: Action,
  task: {
    readonly threadId: string;
    readonly title: string;
    readonly runId: string;
    /** Retries already spent before this action. */
    readonly attempts: number;
    readonly max: number;
    readonly error: string | null;
  },
): void {
  // A loop or a silence is first interrupted; its retry follows and is not logged twice.
  const crashed = action.type === "retry" && action.cause.kind === "crash";
  if (action.type !== "fail" && action.type !== "interrupt" && !crashed) return;
  const givenUp = action.type === "fail";
  const attempt = Math.min(task.attempts + 1, task.max);
  addLog({
    key: `watchdog:${action.type}:${task.runId}`,
    level: givenUp ? "essential" : "secondary",
    summary: givenUp
      ? `The task of "${task.title}" still failed after ${task.max} attempts: ${WHY[action.cause.kind]}.`
      : `The run of "${task.title}" was restarted because ${WHY[action.cause.kind]} (attempt ${attempt}/${task.max}).`,
    fix: givenUp
      ? "Open the discussion, check the account and the last step, then send the task again."
      : "Nothing to do: the task is retried by itself.",
    details: [
      "Source: watchdog",
      `Thread: ${task.threadId}`,
      `Run: ${task.runId}`,
      `Error: ${task.error ?? "(none)"}`,
    ].join("\n"),
  });
}
