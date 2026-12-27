import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/shell";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import type { ThreadQueue } from "../claudeAuto/runner";

/** Time always left to cancel, even with no delay. */
export const SAFETY_SECONDS = 5;

export const countdownSeconds = (delaySeconds: number) => Math.max(SAFETY_SECONDS, delaySeconds);

type Shell = Pick<
  EnvironmentThreadShell,
  | "runtime"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "remoteWorking"
  | "pendingBackgroundTasks"
>;

/** A reply, a question, background work or a prompt queue that has not finished. */
export function isWorkPending(
  threads: ReadonlyArray<{ readonly shell: Shell; readonly queue: ThreadQueue | undefined }>,
): boolean {
  return threads.some(
    ({ shell, queue }) =>
      threadRuntimeIsActive(shell.runtime) ||
      shell.hasPendingApprovals ||
      shell.hasPendingUserInput ||
      shell.remoteWorking === true ||
      backgroundWorkHoldsCompletion(shell.pendingBackgroundTasks ?? []) ||
      (queue !== undefined &&
        (queue.interrupting !== undefined ||
          (queue.batch === true && queue.sent !== undefined) ||
          ((!queue.paused || queue.batch === true) &&
            queue.items.some((item) => item.text.trim() !== "")))),
  );
}

/** The switch. It lives in memory only, so a restart always finds it off. */
export const usePowerSwitch = create<{
  readonly armed: EnvironmentId | null;
  readonly arm: (environmentId: EnvironmentId | null) => void;
}>((set) => ({ armed: null, arm: (armed) => set({ armed }) }));
