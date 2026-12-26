import { durationClock } from "@t3tools/client-runtime/clock";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import { useGT, useLocale } from "gt-react";
import { useEffect, useEffectEvent, useState } from "react";

import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";

import { tickTextContent } from "../../lib/tickTextContent";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { readProject, useQuietThreadProjection } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { environmentThreadDetails } from "../../state/threads";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { useSkillLibrary } from "../claudeSkills/useSkillLibrary";
import {
  complexityOf,
  estimateSeconds,
  expectedOutputTokens,
  imageTokens,
  remainingSeconds,
  textTokens,
} from "./estimate";
import { LimitImpact } from "./LimitImpact";
import { formatClock, useModelSpeeds, useReplyDurations } from "./timing";

/** What the reply has written so far, read without subscribing to every streamed word. */
function generatedTokens(threadRef: ScopedThreadRef, runId: string): number {
  const projection = appAtomRegistry.get(
    environmentThreadDetails.threadAtom(threadRef),
  )?.projection;
  if (!projection) return 0;
  return projection.turnItems.reduce(
    (sum, item) =>
      item.runId === runId && (item.type === "assistant_message" || item.type === "reasoning")
        ? sum + textTokens(item.text)
        : sum,
    0,
  );
}

/** The running turn's tokens, time spent and time left. Counted as soon as a message is sent. */
export function TurnProgress({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const locale = useLocale();
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const run = projection?.runs.findLast(
    (entry) => entry.status === "running" || entry.status === "waiting",
  );
  const message = projection?.messages.find((entry) => entry.id === run?.userMessageId);
  const [speeds] = useModelSpeeds();
  const [durations] = useReplyDurations();
  const { skills } = useSkillLibrary(threadRef.environmentId);
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, { reportFailure: false });
  const [counted, setCounted] = useState<{
    readonly runId: string;
    readonly tokens: number;
    readonly history: number;
  }>();

  const runId = run?.id;
  const messageId = message?.id;
  // Reads the latest projection, but only runs when a request is sent.
  const countSent = useEffectEvent(async () => {
    if (message === undefined || projection === undefined) return { tokens: 0, history: 0 };
    const project = readProject({
      environmentId: threadRef.environmentId,
      projectId: projection.thread.projectId,
    });
    const cwd = projection.thread.worktreePath ?? project?.workspaceRoot;
    let tokens = textTokens(message.text);
    for (const attachment of message.attachments) {
      tokens +=
        attachment.type === "image"
          ? imageTokens(1_092, 1_092)
          : Math.ceil(attachment.sizeBytes / 3.8);
    }
    for (const token of collectComposerInlineTokens(`${message.text} `)) {
      if (token.type !== "mention" || cwd === undefined) continue;
      const read = await readFile({
        environmentId: threadRef.environmentId,
        input: { cwd, relativePath: token.value, allowMissing: true },
      });
      if (read._tag === "Success" && read.value.exists !== false) {
        tokens += Math.ceil(read.value.byteLength / 3.8);
      }
    }
    if (projection.runs.length <= 1) {
      for (const skill of skills) {
        if (!skill.enabled) continue;
        if (skill.projectId !== undefined && skill.projectId !== projection.thread.projectId) {
          continue;
        }
        tokens += textTokens(`${skill.description}\n${skill.instructions}`);
      }
    }
    // The context the conversation already held before this request.
    const history =
      projection.providerTurns.findLast(
        (turn) => turn.runAttemptId !== run?.activeAttemptId && turn.tokenUsage,
      )?.tokenUsage?.usedTokens ?? 0;
    return { tokens: tokens + history, history };
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- counts the sent request once, reading its mentioned files from the environment
  useEffect(() => {
    if (runId === undefined || messageId === undefined) return;
    let cancelled = false;
    void countSent().then((count) => {
      if (!cancelled) setCounted({ runId, ...count });
    });
    return () => {
      cancelled = true;
    };
  }, [runId, messageId]);

  if (!run?.startedAt) return null;
  const startMs = DateTime.toEpochMillis(run.startedAt);
  const model = run.modelSelection.model;
  const effort = run.modelSelection.options?.find((option) =>
    /effort|reasoning|thinking/i.test(option.id),
  )?.value;
  const input = counted?.runId === run.id ? counted.tokens : undefined;
  const request = {
    measured: speeds[model],
    complexity: complexityOf(message?.text ?? ""),
    effort: typeof effort === "string" ? effort : undefined,
    inputTokens: input ?? 0,
  };
  const expectedMs =
    estimateSeconds(request) !== null ? estimateSeconds(request)! * 1000 : durations[model];
  const expectedOutput = expectedOutputTokens(request);
  const number = new Intl.NumberFormat(locale);
  const host = durationClock(threadRef.environmentId, startMs);

  return (
    <div
      data-feature="turn-progress"
      className="flex flex-wrap gap-x-3 px-1 text-muted-foreground text-xs tabular-nums"
    >
      {counted?.runId === run.id ? (
        <LimitImpact
          instanceId={run.modelSelection.instanceId}
          request={{
            id: run.id,
            tokens: Math.round(counted.tokens - counted.history * 0.9 + (expectedOutput ?? 0)),
          }}
        />
      ) : null}
      <span
        ref={tickTextContent(
          () => {
            const written = generatedTokens(threadRef, run.id);
            return input === undefined
              ? gt`Counting tokens…`
              : gt`~${{ input: number.format(input) }} tokens engaged · ~${{ output: number.format(written) }} generated`;
          },
          true,
          host,
        )}
      />
      <span
        ref={tickTextContent(
          (nowMs) => gt`Elapsed: ${{ time: formatClock(nowMs - startMs) }}`,
          true,
          host,
        )}
      />
      <span
        ref={tickTextContent(
          (nowMs) => {
            const left = remainingSeconds({
              elapsedMs: nowMs - startMs,
              expectedMs,
              generated: generatedTokens(threadRef, run.id),
              expectedOutput,
            });
            return left === null
              ? gt`Estimated remaining: unknown`
              : left === 0
                ? gt`Estimated remaining: finishing…`
                : gt`Estimated remaining: ~${{ time: formatClock(left * 1000) }}`;
          },
          true,
          host,
        )}
      />
    </div>
  );
}
