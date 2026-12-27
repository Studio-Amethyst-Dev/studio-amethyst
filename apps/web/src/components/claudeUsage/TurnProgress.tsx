import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { durationClock } from "@t3tools/client-runtime/clock";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import { useAtomValue } from "@effect/atom-react";
import { useGT, useLocale } from "gt-react";
import { useEffect, useEffectEvent, useState } from "react";

import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";

import { tickTextContent } from "../../lib/tickTextContent";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { readProject, useQuietThreadProjection } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { environmentThreadDetails } from "../../state/threads";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { primaryServerProvidersAtom } from "../../state/server";
import { useSaverStore } from "../claudeSaver/saver";
import { useSkillLibrary } from "../claudeSkills/useSkillLibrary";
import { beginTurn, endTurn, updateCalibration } from "./calibration";
import { backendForDriver, effortOf, modelWeight, predictTurn, sessionUnits } from "./engine";
import { complexityOf, imageTokens, textTokens } from "./estimate";
import { finishEta, planEta, readLearned, sampleEta } from "./eta";
import { LimitImpact } from "./LimitImpact";
import { addLiveUsage } from "./live";
import { formatClock, useModelSpeeds } from "./timing";

/** What the reply has written so far, read without subscribing to every streamed word. */
function generatedTokens(threadRef: ScopedThreadRef, runId: string, visibleOnly = false): number {
  const projection = appAtomRegistry.get(
    environmentThreadDetails.threadAtom(threadRef),
  )?.projection;
  if (!projection) return 0;
  return projection.turnItems.reduce(
    (sum, item) =>
      item.runId === runId &&
      (item.type === "assistant_message" || (!visibleOnly && item.type === "reasoning"))
        ? sum + textTokens(item.text)
        : sum,
    0,
  );
}

function recordFinished(threadRef: ScopedThreadRef, runId: string) {
  const projection = appAtomRegistry.get(
    environmentThreadDetails.threadAtom(threadRef),
  )?.projection;
  const run = projection?.runs.find((entry) => entry.id === runId);
  if (!projection || !run || run.status !== "completed") return;
  const attempts = new Set(
    projection.attempts.flatMap((attempt) => (attempt.runId === run.id ? [attempt.id] : [])),
  );
  let input = 0;
  let generated = 0;
  for (const turn of projection.providerTurns) {
    if (turn.runAttemptId === null || !attempts.has(turn.runAttemptId)) continue;
    const usage = turn.turnTokenUsage ?? turn.tokenUsage;
    const cached = usage?.cachedInputTokens ?? 0;
    input += Math.max(0, (usage?.inputTokens ?? 0) - cached) + cached / 10;
    generated += usage?.outputTokens ?? 0;
  }
  const { instanceId, model } = run.modelSelection;
  const driver =
    appAtomRegistry
      .get(primaryServerProvidersAtom)
      .find((provider) => provider.instanceId === instanceId)?.driver ?? "";
  finishEta(run.id, {
    driver,
    model,
    effort: effortOf(run.modelSelection.options, backendForDriver(driver)),
    outputTokens: generatedTokens(threadRef, run.id, true),
  });
  const weight = modelWeight(backendForDriver(driver), model);
  const units = sessionUnits({ input, generated, weight });
  updateCalibration((state) => endTurn(state, instanceId, model, units));
}

/** The running turn's tokens, time spent and time left. Counted as soon as a message is sent. */
function TurnProgressModule({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const locale = useLocale();
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const run = projection?.runs.findLast(
    (entry) => entry.status === "running" || entry.status === "waiting",
  );
  const message = projection?.messages.find((entry) => entry.id === run?.userMessageId);
  const [speeds] = useModelSpeeds();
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

  const [saver] = useSaverStore();
  // Tells the quota gauges what this reply has cost so far.
  const publish = useEffectEvent(() => {
    if (!run || counted?.runId !== run.id) return;
    const instanceId = run.modelSelection.instanceId;
    addLiveUsage({
      instanceId,
      runId: run.id,
      // Resent history weighs little against a limit.
      tokens: Math.round(
        counted.tokens - counted.history * 0.9 + generatedTokens(threadRef, run.id),
      ),
      windows:
        appAtomRegistry
          .get(primaryServerProvidersAtom)
          .find((provider) => provider.instanceId === instanceId)?.usageLimits?.windows ?? [],
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- samples the streamed reply, which this component does not subscribe to
  useEffect(() => {
    if (runId === undefined) return;
    publish();
    const timer = window.setInterval(publish, 2_000);
    return () => window.clearInterval(timer);
  }, [runId]);

  const providers = useAtomValue(primaryServerProvidersAtom);
  // Measures what a finished turn cost its account, for the next estimate.
  const startCalibration = useEffectEvent(() => {
    if (!run) return;
    const instanceId = run.modelSelection.instanceId;
    const window = providers
      .find((provider) => provider.instanceId === instanceId)
      ?.usageLimits?.windows.find((entry) => entry.kind === "session");
    if (window) updateCalibration((state) => beginTurn(state, instanceId, window));
  });
  const finishCalibration = useEffectEvent((finished: string) =>
    recordFinished(threadRef, finished),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores the turn's cost in localStorage once the run is over
  useEffect(() => {
    if (runId === undefined) return;
    startCalibration();
    return () => finishCalibration(runId);
  }, [runId]);

  if (!run?.startedAt) return null;
  const startMs = DateTime.toEpochMillis(run.startedAt);
  const model = run.modelSelection.model;
  const driver =
    providers.find((entry) => entry.instanceId === run.modelSelection.instanceId)?.driver ?? "";
  const backend = backendForDriver(driver);
  const input = counted?.runId === run.id ? counted.tokens : undefined;
  const effort = effortOf(run.modelSelection.options, backend);
  const complexity = complexityOf(message?.text ?? "");
  const prediction = predictTurn({
    backend,
    effort,
    complexity,
    measured: speeds[model],
    inputTokens: input ?? 0,
  });
  const expectedOutput =
    prediction.output === null ? null : prediction.reasoning + prediction.output;
  const number = new Intl.NumberFormat(locale);
  const host = durationClock(threadRef.environmentId, startMs);
  const plan = planEta({
    driver,
    model,
    effort,
    complexity,
    inputTokens: input ?? 0,
    learned: readLearned(driver, model),
  });
  const sample = (nowMs: number) =>
    sampleEta(run.id, {
      nowMs,
      startMs,
      visible: generatedTokens(threadRef, run.id, true),
      plan,
    });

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
            model,
            input: Math.round(counted.tokens - counted.history * 0.9),
            generated: expectedOutput ?? prediction.reasoning,
          }}
        />
      ) : null}
      <span
        ref={tickTextContent(
          () => {
            const written = generatedTokens(threadRef, run.id);
            return input === undefined
              ? gt`Counting tokens…`
              : gt`Used: ~${{ total: number.format(input + written) }} tokens (${{ input: number.format(input) }} engaged, ${{ output: number.format(written) }} generated) · Saved: ${{ saved: number.format(saver.savedByMessage?.[run.userMessageId] ?? 0) }} tokens`;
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
            const eta = sample(nowMs);
            return eta.visible === 0
              ? gt`Thinking…`
              : gt`Writing (~${{ speed: number.format(Math.round(eta.speed ?? plan.speed)) }} tok/s)`;
          },
          true,
          host,
        )}
      />
      <span
        ref={tickTextContent(
          (nowMs) =>
            gt`Estimated remaining: ~${{ time: formatClock(sample(nowMs).remainingSeconds * 1000) }}`,
          true,
          host,
        )}
      />
    </div>
  );
}

export const TurnProgress = studioModule("TurnProgress", TurnProgressModule);
