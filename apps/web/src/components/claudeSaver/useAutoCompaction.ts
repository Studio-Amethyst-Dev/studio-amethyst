import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect, useRef } from "react";

import { useQuietThreadProjection } from "../../state/entities";
import { usesModelSummary, useStudioSettings } from "../claudeSettings/studioSettings";
import { addSavedTokens, effectiveSaver, shouldCompact, useSaverStore } from "./saver";
import { useModelSummary } from "./summaries";

/**
 * Compacts the open thread once its context passes the saver's threshold, through the same
 * command as the Compact button. It also counts what each compaction removed.
 */
export function useAutoCompaction(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly projectKey: string | null;
  /** Null unless compaction can start right now. */
  readonly compact: (() => void) | null;
}) {
  const projection = useQuietThreadProjection(input.threadRef)?.projection;
  const [store] = useSaverStore();
  const attempted = useRef<string | null>(null);
  const counted = useRef<{ thread: string; ids: Set<string> } | null>(null);
  const threadKey = input.threadRef ? scopedThreadKey(input.threadRef) : null;
  const studio = useStudioSettings();
  const settings = effectiveSaver(store, { projectKey: input.projectKey, threadKey }, studio);
  const compactions = (projection?.turnItems ?? []).flatMap((item) =>
    item.type === "compaction" && item.status === "completed" ? [item] : [],
  );
  const lastRun = projection?.runs.findLast((run) => run.status === "completed");
  const used =
    projection?.providerTurns.findLast((turn) => turn.tokenUsage)?.tokenUsage?.usedTokens ?? 0;
  const due =
    threadKey !== null &&
    lastRun !== undefined &&
    // Not the compaction's own run, whose usage may still be the old one.
    !compactions.some((item) => item.runId === lastRun.id) &&
    studio.compactionEngine === "native" &&
    shouldCompact(settings, used, compactions.at(-1)?.afterTokenCount)
      ? `${threadKey}:${lastRun.id}`
      : null;
  const { compact } = input;
  useModelSummary({
    threadKey,
    projection,
    runId: lastRun?.id ?? null,
    due:
      usesModelSummary(studio.compactionEngine) &&
      settings.enabled &&
      settings.compaction &&
      !settings.window &&
      used > settings.threshold,
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- dispatches the compaction command to the server once per finished run
  useEffect(() => {
    if (due === null || compact === null || attempted.current === due) return;
    attempted.current = due;
    compact();
  }, [due, compact]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- adds newly finished compactions to the localStorage counter
  useEffect(() => {
    if (threadKey === null || projection === undefined) return;
    const finished = projection.turnItems.flatMap((item) =>
      item.type === "compaction" && item.status === "completed" ? [item] : [],
    );
    // What was already there when the thread opened is not counted again.
    if (counted.current?.thread !== threadKey) {
      counted.current = { thread: threadKey, ids: new Set(finished.map((item) => item.id)) };
      return;
    }
    for (const item of finished) {
      if (counted.current.ids.has(item.id)) continue;
      counted.current.ids.add(item.id);
      if (settings.enabled) {
        addSavedTokens(threadKey, (item.beforeTokenCount ?? 0) - (item.afterTokenCount ?? 0));
      }
    }
  }, [threadKey, projection, settings.enabled]);
}
