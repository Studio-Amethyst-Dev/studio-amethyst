import { STUDIO_SUMMARY_MAX_CHARS } from "@t3tools/contracts/studio";
import { useEffect } from "react";

import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { type DigestMessage, summarySource } from "./digest";

/** Summaries written ahead of the next send, by thread key; lost on reload, then rebuilt. */
const summaries = new Map<string, { readonly runId: string; readonly text: string }>();
const requested = new Set<string>();

/** The summary of this thread, while no reply has finished since it was written. */
export function cachedSummary(
  threadKey: string,
  runs: ReadonlyArray<{ readonly id: string; readonly status: string }>,
): string | undefined {
  const entry = summaries.get(threadKey);
  const last = runs.findLast((run) => run.status === "completed");
  return entry && entry.runId === last?.id ? entry.text : undefined;
}

/** Asks the chosen free or local model for a summary once a reply pushes past the threshold. */
export function useModelSummary(input: {
  readonly threadKey: string | null;
  readonly projection: { readonly messages: ReadonlyArray<DigestMessage> } | undefined;
  readonly runId: string | null;
  readonly due: boolean;
}) {
  const environmentId = usePrimaryEnvironmentId();
  const { summaryGenerator, summaryModel, keptTurns } = useStudioSettings();
  const summarize = useAtomCommand(serverEnvironment.studioSummarize, { reportFailure: false });
  const { threadKey, projection, runId, due } = input;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- one model request per finished reply, sent to the server
  useEffect(() => {
    if (!due || !threadKey || !runId || !projection || environmentId === null) return;
    if (summaryGenerator === "" || summaryModel === "") return;
    const key = `${threadKey}:${runId}:${summaryGenerator}:${summaryModel}`;
    if (requested.has(key)) return;
    const text = summarySource(projection.messages, keptTurns, STUDIO_SUMMARY_MAX_CHARS).trim();
    if (text === "") return;
    requested.add(key);
    void summarize({
      environmentId,
      input: { generatorId: summaryGenerator, model: summaryModel, text },
    }).then((result) => {
      if (result._tag === "Success") {
        summaries.set(threadKey, { runId, text: result.value.summary });
      }
    });
  }, [
    due,
    threadKey,
    runId,
    projection,
    environmentId,
    summaryGenerator,
    summaryModel,
    keptTurns,
    summarize,
  ]);
}
