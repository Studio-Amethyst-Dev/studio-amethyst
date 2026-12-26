import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type { RunId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import { useGT, useLocale } from "gt-react";

import { tickTextContent } from "../../lib/tickTextContent";
import { useQuietThreadProjection } from "../../state/entities";
import { formatClock, useReplyDurations } from "./timing";

/** Header of a reasoning block: time spent, time expected to remain and the turn's tokens. */
function ReasoningStatsModule(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly runId: RunId | null;
  readonly startMs: number;
  readonly endMs: number | null;
  readonly live: boolean;
}) {
  const gt = useGT();
  const locale = useLocale();
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const [durations] = useReplyDurations();
  const run = projection?.runs.find((entry) => entry.id === props.runId);
  const turn = projection?.providerTurns.findLast(
    (entry) => run !== undefined && entry.runAttemptId === run.activeAttemptId,
  );
  const usage = turn?.turnTokenUsage;
  const input = usage?.inputTokens ?? turn?.tokenUsage?.inputTokens;
  const output = usage?.outputTokens ?? turn?.tokenUsage?.outputTokens;
  const count = (value: number | undefined) =>
    value === undefined ? "?" : new Intl.NumberFormat(locale).format(value);
  const total = input === undefined || output === undefined ? undefined : input + output;
  const expectedMs = run ? durations[run.modelSelection.model] : undefined;
  const { startMs, endMs, live } = props;
  const runStartMs = run?.startedAt ? DateTime.toEpochMillis(run.startedAt) : startMs;

  const elapsed = (nowMs: number) => formatClock((live ? nowMs : (endMs ?? startMs)) - startMs);
  const remaining = (nowMs: number) => {
    const left = expectedMs === undefined ? 0 : expectedMs - (nowMs - runStartMs);
    return left > 0 ? gt`~${{ time: formatClock(Math.ceil(left / 1000) * 1000) }} left` : "";
  };
  return (
    <p className="flex flex-wrap gap-x-3 text-muted-foreground text-xs tabular-nums">
      <span ref={tickTextContent(elapsed, live)} />
      {live ? <span ref={tickTextContent(remaining, true)} /> : null}
      <span>
        {gt`Input: ${{ input: count(input) }} · Output: ${{ output: count(output) }} · Total: ${{ total: count(total) }}`}
      </span>
    </p>
  );
}

export const ReasoningStats = studioModule("ReasoningStats", ReasoningStatsModule);
