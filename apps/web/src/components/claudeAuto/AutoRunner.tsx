import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { RunId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react";

import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { newMessageId } from "../../lib/utils";
import { useQuietThreadShells, useThreadProjection } from "../../state/entities";
import { primaryServerProvidersAtom, primaryServerSettingsAtom } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { expandModCommand, modPreamble, runningMods } from "../claudeMods/mods";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { billingOf } from "../claudeUsage/billing";
import { useBudgets } from "../claudeUsage/budget";
import { useAccountUsage } from "../claudeUsage/useAccountUsage";
import { ringAlert } from "../claudeNotice/alerts";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import {
  ACTIVE_RUN_STATUSES,
  applyAction,
  decide,
  detectLoop,
  detectStall,
  NEXT_DELAY_MS,
  retryMessage,
} from "./runner";
import { useAutoStore, useAutoView } from "./store";
import { logRestart } from "./watchLog";

const TICK_MS = 5_000;

function useTick() {
  return useSyncExternalStore(
    (listener) => {
      const timer = window.setInterval(listener, TICK_MS);
      return () => window.clearInterval(timer);
    },
    () => Math.floor(Date.now() / TICK_MS) * TICK_MS,
    () => 0,
  );
}

/** Watches one thread: sends its queued prompts and restarts a run that loops or freezes. */
function ThreadRunner({ shell }: { readonly shell: EnvironmentThreadShell }) {
  const threadRef = scopeThreadRef(shell.environmentId, shell.id);
  const threadKey = scopedThreadKey(threadRef);
  const projection = useThreadProjection(threadRef)?.projection;
  const { store, queueFor, update } = useAutoStore();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const updateMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const overBudget = useAutoView(
    (view) => view.overBudget[shell.modelSelection.instanceId] !== undefined,
  );
  const gt = useGT();
  const now = useTick();
  const { maxRetries } = useStudioSettings();
  const activity = useRef({ projection: undefined as typeof projection, at: 0 });
  const resumeArmed = useRef<string | null>(null);
  const nextAt = useRef<number | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- dispatches server commands when the thread's state calls for them
  useEffect(() => {
    if (!projection) return;
    // Any change of the thread, streamed text included, is a sign of life.
    if (activity.current.projection !== projection) {
      activity.current = { projection, at: Date.now() };
    }
    const queue = queueFor(threadKey);
    const run = projection.runs.reduce<(typeof projection.runs)[number] | null>(
      (latest, entry) =>
        entry.status !== "queued" && (!latest || entry.ordinal > latest.ordinal) ? entry : latest,
      null,
    );
    const active = run !== null && ACTIVE_RUN_STATUSES.includes(run.status);
    const asking = projection.runtimeRequests.some((request) => request.status === "pending");
    const limited =
      shell.runtime?.status === "failed" && shell.runtime.lastErrorClass === "usage_limit";

    // The batch is over once the reply to its last prompt ends.
    if (
      queue.batch &&
      !active &&
      !queue.interrupting &&
      queue.items.length === 0 &&
      run !== null &&
      run.userMessageId === queue.sent?.messageId
    ) {
      update(threadKey, (current) => ({ ...current, batch: false }));
      if (run.status === "completed") {
        ringAlert("queueEnd", { title: gt`All queued prompts are done`, body: shell.title });
      }
    }

    // A queue waiting on a quota resumes by itself at the reset, on the server.
    const resetAt = shell.runtime?.usageLimitResetAt;
    if (
      limited &&
      resetAt &&
      run &&
      queue.items.length > 0 &&
      shell.limitRecovery?.autoResume !== true &&
      resumeArmed.current !== run.id
    ) {
      resumeArmed.current = run.id;
      void updateMetadata({
        environmentId: shell.environmentId,
        input: {
          threadId: shell.id,
          limitRecovery: { runId: run.id, resetAt, autoResume: true },
        },
      });
    }

    // Remembered so that a crash is still known once the run is no longer active.
    if (active && store.watchdog.enabled && queue.watched !== run.id) {
      update(threadKey, (current) => ({ ...current, watched: run.id }));
      return;
    }

    const items = run ? projection.turnItems.filter((item) => item.runId === run.id) : [];
    const problem =
      active && run.status !== "waiting" && store.watchdog.enabled
        ? (detectLoop(items) ??
          detectStall({
            items,
            silentMs: Date.now() - activity.current.at,
            thresholdMs: store.watchdog.stallSeconds * 1000,
            held: asking || (shell.pendingBackgroundTasks?.length ?? 0) > 0,
          }))
        : null;

    const runState = run
      ? { id: run.id, userMessageId: run.userMessageId, status: run.status }
      : null;
    const action = decide({
      queue,
      run: runState,
      active,
      problem,
      waiting:
        asking ||
        // A prompt being typed is not ready.
        document.activeElement?.getAttribute("data-auto-prompt") === threadKey ||
        limited ||
        overBudget ||
        projection.runs.some((entry) => entry.status === "queued"),
      restartManual: store.watchdog.restartMine !== false,
      now: Date.now(),
      maxRetries,
    });

    const silent =
      action.type === "none" && problem?.kind === "stall" && !queue.interrupting ? problem : null;
    useAutoView.setState(({ stalled }) => {
      if ((stalled[threadKey]?.detail ?? null) === (silent?.detail ?? null)) return {};
      const next = { ...stalled };
      if (silent) next[threadKey] = silent;
      else delete next[threadKey];
      return { stalled: next };
    });
    if (action.type !== "next") nextAt.current = null;
    if (action.type === "none") return;
    const send = () => {
      if (action.type === "next" && !queue.batch) {
        ringAlert("queueStart", { title: gt`The prompt queue started`, body: shell.title });
      }

      const messageId = newMessageId();
      const prompt =
        projection.messages.find((message) => message.id === run?.userMessageId)?.text ?? "";
      update(threadKey, (current) =>
        applyAction(current, action, { run: runState, messageId, prompt, now: Date.now() }),
      );
      logRestart(action, {
        threadId: shell.id,
        title: shell.title,
        runId: run?.id ?? "",
        attempts: queue.attempts,
        max: maxRetries,
        error: shell.runtime?.lastError ?? null,
      });
      if (action.type === "interrupt") {
        void interrupt({
          environmentId: shell.environmentId,
          input: { threadId: shell.id, ...(run ? { runId: RunId.make(run.id) } : {}) },
        });
      } else if (action.type === "next" || action.type === "retry") {
        void startTurn({
          environmentId: shell.environmentId,
          input: {
            threadId: shell.id,
            message: {
              messageId,
              role: "user",
              text:
                action.type === "next"
                  ? (projection.messages.length === 0 ? modPreamble(runningMods()) : "") +
                    expandModCommand(action.item.text, runningMods())
                  : retryMessage(action.attempt, action.cause, maxRetries),
              attachments: [],
            },
            ...(action.type === "next" && action.item.selection
              ? {
                  modelSelection: {
                    instanceId: ProviderInstanceId.make(action.item.selection.instanceId),
                    model: action.item.selection.model,
                  },
                }
              : {}),
            runtimeMode: shell.runtimeMode,
            interactionMode: DEFAULT_INTERACTION_MODE,
            dispatchMode: "start",
          },
        }).then((result) => {
          // A prompt that could not leave goes back to the head of its queue.
          if (result._tag !== "Failure") return;
          update(threadKey, (current) => ({
            ...current,
            sent: undefined,
            paused: true,
            items: action.type === "next" ? [action.item, ...current.items] : current.items,
            history:
              action.type === "next" ? current.history?.slice(0, -1) : (current.history ?? []),
          }));
        });
      }
    };
    if (action.type !== "next") {
      send();
      return;
    }
    // Every render decides again, so the delay keeps its first deadline.
    nextAt.current ??= Date.now() + NEXT_DELAY_MS;
    const timer = window.setTimeout(
      () => {
        nextAt.current = null;
        send();
      },
      Math.max(0, nextAt.current - Date.now()),
    );
    return () => window.clearTimeout(timer);
  });
  // `now` is read so that a silence is noticed without any event.
  return <span hidden data-auto-runner={now > 0 ? shell.id : undefined} />;
}

/** Holds the queue of an account that spent the budget the user set for it. */
function BudgetProbe(props: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
}) {
  const budgets = useBudgets();
  const budget = budgets.budgetFor(props.entry.instanceId);
  const usage = useAccountUsage(props.entry, props.entries, budget, budgets.eurPerUsd);
  const over = budget.budgetEur !== undefined && usage.spentEur >= budget.budgetEur;
  const resetMs = usage.period.resetMs;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the query result for the runners and the limit card
  useEffect(() => {
    useAutoView.setState(({ overBudget }) => {
      const next = { ...overBudget };
      if (over) next[props.entry.instanceId] = resetMs;
      else delete next[props.entry.instanceId];
      return { overBudget: next };
    });
  }, [over, resetMs, props.entry.instanceId]);
  return null;
}

/** One tab at a time runs the queues, so a prompt is never sent twice. */
function useSoleRunner() {
  // Without the lock API there is nothing to share it with.
  const [sole, setSole] = useState(() => !navigator.locks);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds a browser lock shared by the tabs of this app
  useEffect(() => {
    if (!navigator.locks) return;
    const abort = new AbortController();
    let release = () => {};
    void navigator.locks
      .request("t3code-auto-queue", { signal: abort.signal }, () => {
        setSole(true);
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      })
      .catch(() => undefined);
    return () => {
      abort.abort();
      release();
    };
  }, []);
  return sole;
}

function AutoRunnerModule() {
  const sole = useSoleRunner();
  const shells = useQuietThreadShells();
  const { store } = useAutoStore();
  const budgets = useBudgets();
  const instances = useAtomValue(primaryServerSettingsAtom).providerInstances;
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  if (!sole) return null;
  const watched = shells.filter((shell) => {
    if (shell.archivedAt || shell.lineage.parentThreadId !== null) return false;
    const queue = store.queues[scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id))];
    if (queue && (queue.items.length > 0 || queue.interrupting || queue.batch)) return true;
    if (!store.watchdog.enabled) return false;
    return (
      queue?.watched !== undefined ||
      (queue?.attempts ?? 0) > 0 ||
      shell.runtime?.status === "running"
    );
  });
  return (
    <>
      {watched.map((shell) => (
        <ThreadRunner key={`${shell.environmentId}:${shell.id}`} shell={shell} />
      ))}
      {entries
        .filter(
          (entry) =>
            budgets.budgetFor(entry.instanceId).budgetEur !== undefined &&
            // A plan is held back by its provider's limits, not by a price per token.
            billingOf(
              entry.snapshot.auth,
              instances[entry.instanceId],
              (entry.snapshot.usageLimits?.windows.length ?? 0) > 0,
            ) !== "subscription",
        )
        .map((entry) => (
          <BudgetProbe key={entry.instanceId} entry={entry} entries={entries} />
        ))}
    </>
  );
}

export const AutoRunner = studioModule("AutoRunner", AutoRunnerModule, { floating: true });
