import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useLocale } from "gt-react";

import { useQuietThreadProjection } from "../../state/entities";
import { useSaverStore } from "../claudeSaver/saver";

type Projection = NonNullable<ReturnType<typeof useQuietThreadProjection>>["projection"];

/** The input and output tokens the provider counted for one run. */
export function runTokens(projection: Projection, runId: RunId): number {
  const attempts = new Set(
    projection.attempts.flatMap((attempt) => (attempt.runId === runId ? [attempt.id] : [])),
  );
  let used = 0;
  for (const turn of projection.providerTurns) {
    if (turn.runAttemptId === null || !attempts.has(turn.runAttemptId)) continue;
    const usage = turn.turnTokenUsage ?? turn.tokenUsage;
    used += (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
  }
  return used;
}

/** What a finished reply used, and what the token saver spared when its message was sent. */
function MessageTokensModule({
  threadRef,
  runId,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly runId: RunId;
}) {
  const gt = useGT();
  const locale = useLocale();
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const [saver] = useSaverStore();
  const run = projection?.runs.find((entry) => entry.id === runId);
  if (!run || run.status === "running" || run.status === "waiting") return null;
  const used = runTokens(projection!, runId);
  if (used === 0) return null;
  const number = new Intl.NumberFormat(locale);
  return (
    <span data-message-tokens="" className="text-muted-foreground text-xs tabular-nums">
      {gt`Used: ${{ used: number.format(used) }} tokens · Saved: ${{ saved: number.format(saver.savedByMessage?.[run.userMessageId] ?? 0) }} tokens`}
    </span>
  );
}

export const MessageTokens = studioModule("MessageTokens", MessageTokensModule);
