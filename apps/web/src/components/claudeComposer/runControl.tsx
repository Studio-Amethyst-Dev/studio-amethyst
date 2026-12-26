import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { OrchestrationV2Run } from "@t3tools/contracts/orchestrationV2";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { RegistryContext } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { PauseIcon, PlayIcon } from "lucide-react";
import { createContext, use, useContext, useState } from "react";

import { newMessageId } from "../../lib/utils";
import { environmentThreadDetails } from "../../state/threads";
import { orchestrationEnvironment } from "../../state/orchestration";
import { threadEnvironment } from "../../state/threads";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";

/** What a resume on another model carries over, newest kept when it is longer. */
const MAX_CARRIED_CHARS = 24_000;

interface RunControl {
  /** The run whose message pauses or resumes in place; every other message branches. */
  readonly runId: RunId | null;
  readonly state: "running" | "paused" | null;
  readonly busy: boolean;
  readonly toggle: () => void;
  readonly branch: (runId: RunId, sourceThreadId: ThreadId) => void;
}

export const RunControlContext = createContext<RunControl | null>(null);

/** A resumed run has no message of its own, so its control stays on the message it continues. */
function rootRun(runs: ReadonlyArray<OrchestrationV2Run>, run: OrchestrationV2Run) {
  const chain = [run];
  let current = run;
  while (current.manualContinuationOfRunId !== undefined) {
    const parent = runs.find((entry) => entry.id === current.manualContinuationOfRunId);
    if (!parent) break;
    chain.push(parent);
    current = parent;
  }
  return chain;
}

export function useRunControl(input: {
  readonly environmentId: EnvironmentId;
  readonly runs: ReadonlyArray<OrchestrationV2Run> | null;
  readonly detailRef: ScopedThreadRef | null;
  readonly activeRunId: RunId | null;
  readonly canInterrupt: boolean;
  readonly canOperate: boolean;
  readonly canResumeNatively: boolean;
  readonly runtimeMode: RuntimeMode;
  readonly readModelSelection: () => ModelSelection | undefined;
  readonly onPause: () => Promise<unknown>;
  readonly onResume: () => Promise<unknown>;
  readonly onFork: (input: {
    readonly sourceThreadId: ThreadId;
    readonly runId: RunId;
  }) => Promise<ThreadId | undefined>;
}): RunControl | null {
  const gt = useGT();
  const [busy, setBusy] = useState(false);
  const registry = useContext(RegistryContext);
  const loadItem = useAtomQueryRunner(orchestrationEnvironment.turnItem, { reportFailure: false });
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const { runs, activeRunId } = input;
  const latest =
    runs?.reduce<OrchestrationV2Run | null>(
      (best, run) => (best === null || run.ordinal > best.ordinal ? run : best),
      null,
    ) ?? null;
  const running = activeRunId !== null && input.canInterrupt;
  const offered =
    input.canOperate && latest !== null && (running || latest.status === "interrupted");
  if (!runs || !input.canOperate) return null;
  const chain = offered && latest ? rootRun(runs, latest) : [];

  // Read before any fork: opening the branch drops the source thread from this view.
  const replyItems = (sourceThreadId: ThreadId, runIds: ReadonlySet<string>) => {
    if (!input.detailRef) return [];
    const thread = registry.get(
      environmentThreadDetails.quietThreadAtom(scopeThreadRef(input.environmentId, sourceThreadId)),
    );
    return (thread?.projection.turnItems ?? []).filter(
      (item) =>
        item.runId !== null &&
        runIds.has(item.runId) &&
        (item.type === "reasoning" || item.type === "assistant_message"),
    );
  };

  /** Sends the earlier reasoning and reply as context, so the chosen model carries on from them. */
  const continueFrom = async (
    items: ReturnType<typeof replyItems>,
    targetThreadId: ThreadId,
    modelSelection: ModelSelection | undefined,
  ) => {
    const parts: string[] = [];
    for (const item of items) {
      const result = await loadItem({
        environmentId: input.environmentId,
        input: { threadId: item.threadId, itemId: item.id },
      });
      if (result._tag === "Failure") throw squashAtomCommandFailure(result);
      const full = result.value.item;
      if (full?.type === "reasoning")
        parts.push(`<think>
${full.text}
</think>`);
      if (full?.type === "assistant_message") parts.push(full.text);
    }
    // Sent to the agent, so it stays English.
    const text = [
      "Continue your previous reply from where it stopped. Do not start over or repeat it.",
      "Below is the reasoning and answer produced so far:",
      parts.join("\n\n").slice(-MAX_CARRIED_CHARS),
    ].join("\n\n");
    const result = await startTurn({
      environmentId: input.environmentId,
      input: {
        threadId: targetThreadId,
        ...(modelSelection ? { modelSelection } : {}),
        message: { messageId: newMessageId(), role: "user", text, attachments: [] },
        runtimeMode: input.runtimeMode,
        interactionMode: DEFAULT_INTERACTION_MODE,
        dispatchMode: "start",
      },
    });
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toastManager.add({ type: "error", title: gt`Could not resume thread.` });
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    if (!latest) return;
    if (running) {
      await input.onPause();
      return;
    }
    const selection = input.readModelSelection();
    const sameModel =
      selection === undefined ||
      (selection.instanceId === latest.modelSelection.instanceId &&
        selection.model === latest.modelSelection.model);
    if (sameModel && input.canResumeNatively) await input.onResume();
    else {
      const items = replyItems(latest.threadId, new Set(chain.map((entry) => entry.id)));
      await continueFrom(items, latest.threadId, selection);
    }
  };

  const branch = async (runId: RunId, sourceThreadId: ThreadId) => {
    // Read first: opening the branch moves the composer to the new thread's model.
    const selection = input.readModelSelection();
    const items = replyItems(sourceThreadId, new Set([runId]));
    const target = await input.onFork({ sourceThreadId, runId });
    if (target) await continueFrom(items, target, selection);
  };

  return {
    runId: chain.at(-1)?.id ?? null,
    state: !offered ? null : running ? "running" : "paused",
    busy,
    toggle: () => void run(toggle),
    branch: (runId, sourceThreadId) => void run(() => branch(runId, sourceThreadId)),
  };
}

function RunControlButtonModule(props: {
  readonly runId: RunId | null;
  readonly sourceThreadId: ThreadId | undefined;
  readonly messageId: MessageId;
}) {
  const gt = useGT();
  const control = use(RunControlContext);
  const { runId, sourceThreadId } = props;
  if (!control || runId === null) return null;
  const inPlace = control.runId === runId && control.state !== null;
  if (!inPlace && sourceThreadId === undefined) return null;
  const pausing = inPlace && control.state === "running";
  return (
    <SharedTooltipTrigger
      label={
        pausing
          ? gt`Pauses the answer being written. Resume here later, and switch model or account if you like.`
          : inPlace
            ? gt`Takes up the answer where it stopped, with the model or account now selected.`
            : gt`Takes up the answer from this message in a new branch, with the model or account now selected.`
      }
      render={
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          disabled={control.busy}
          aria-label={
            pausing
              ? gt`Pause reasoning`
              : inPlace
                ? gt`Resume reasoning`
                : gt`Resume from here in a new branch`
          }
          data-run-control={props.messageId}
          onClick={() =>
            inPlace || sourceThreadId === undefined
              ? control.toggle()
              : control.branch(runId, sourceThreadId)
          }
        />
      }
    >
      {pausing ? <PauseIcon /> : <PlayIcon />}
    </SharedTooltipTrigger>
  );
}

export const RunControlButton = studioModule("RunControlButton", RunControlButtonModule);
