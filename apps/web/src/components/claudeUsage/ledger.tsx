import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import * as DateTime from "effect/DateTime";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";

import { useQuietThreadProjection, useQuietThreadShells } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { effectiveSaver, readSaverStore } from "../claudeSaver/saver";
import { readStudioSettings } from "../claudeSettings/studioSettings";
import { learnProfile, profileKey, rawEstimate, runUsage, type Usage } from "./calc";
import { backendForDriver, effortOf } from "./engine";
import { complexityOf, contentKind, textTokens } from "./estimate";
import { readLearned, turnSeconds } from "./eta";

export interface LedgerEntry {
  readonly model: string;
  readonly usage: Usage;
}

/** Every reply since the app was opened. In memory only: closing the app forgets it. */
export const useLedger = create<{ readonly runs: Readonly<Record<string, LedgerEntry>> }>(() => ({
  runs: {},
}));

interface Started {
  readonly key: string;
  readonly tokens: number;
  readonly seconds: number;
}

const LIVE = ["preparing", "starting", "running", "waiting"];

/** Estimates each reply as it starts, then records what it really used and learns from it. */
function ThreadLedger({ shell }: { readonly shell: EnvironmentThreadShell }) {
  const threadRef = scopeThreadRef(shell.environmentId, shell.id);
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const providers = useAtomValue(primaryServerProvidersAtom);
  const started = useRef(new Map<string, Started>());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records replies as the server reports them, in memory and localStorage
  useEffect(() => {
    if (!projection) return;
    for (const run of projection.runs) {
      const { instanceId, model, options } = run.modelSelection;
      const before = started.current.get(run.id);
      if (LIVE.includes(run.status)) {
        if (before) continue;
        const driver = providers.find((entry) => entry.instanceId === instanceId)?.driver ?? "";
        const text = projection.messages.find((entry) => entry.id === run.userMessageId)?.text;
        if (text === undefined) continue;
        const effort = effortOf(options, backendForDriver(driver));
        const complexity = complexityOf(text);
        const history =
          projection.providerTurns.findLast(
            (turn) => turn.runAttemptId !== run.activeAttemptId && turn.tokenUsage,
          )?.tokenUsage?.usedTokens ?? 0;
        const raw = rawEstimate({
          driver,
          effort,
          complexity,
          history,
          promptTokens: textTokens(text),
        });
        const saver = effectiveSaver(readSaverStore(), {
          projectKey: `${shell.environmentId}:${shell.projectId}`,
          threadKey: scopedThreadKey(threadRef),
        });
        started.current.set(run.id, {
          key: profileKey({
            driver,
            model,
            effort,
            language: contentKind(text),
            engine: saver.enabled ? readStudioSettings().compactionEngine : "off",
          }),
          tokens: raw.engaged,
          seconds: turnSeconds({
            driver,
            model,
            effort,
            complexity,
            inputTokens: raw.input,
            learned: readLearned(driver, model),
          }),
        });
        continue;
      }
      if (!before) continue;
      started.current.delete(run.id);
      const usage = runUsage(projection, run.id);
      useLedger.setState(({ runs }) => ({ runs: { ...runs, [run.id]: { model, usage } } }));
      if (run.status !== "completed" || !run.startedAt || !run.completedAt) continue;
      const context = projection.providerTurns.findLast(
        (turn) => turn.runAttemptId === run.activeAttemptId && turn.tokenUsage,
      )?.tokenUsage?.usedTokens;
      learnProfile(before.key, {
        estimatedTokens: before.tokens,
        actualTokens: context ?? usage.input + usage.output,
        estimatedSeconds: before.seconds,
        actualSeconds:
          (DateTime.toEpochMillis(run.completedAt) - DateTime.toEpochMillis(run.startedAt)) / 1000,
        cacheShare: usage.input > 0 ? usage.cached / usage.input : 0,
      });
    }
  });
  return null;
}

function UsageLedgerModule() {
  const shells = useQuietThreadShells();
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const keyOf = (shell: EnvironmentThreadShell) => `${shell.environmentId}:${shell.id}`;
  const starting = shells.filter(
    (shell) => shell.runtime?.status === "running" && !seen.has(keyOf(shell)),
  );
  // A thread stays watched once it ran, so the end of its reply is seen.
  if (starting.length > 0) setSeen(new Set([...seen, ...starting.map(keyOf)]));
  return (
    <>
      {shells
        .filter((shell) => seen.has(keyOf(shell)))
        .map((shell) => (
          <ThreadLedger key={keyOf(shell)} shell={shell} />
        ))}
    </>
  );
}

export const UsageLedger = studioModule("UsageLedger", UsageLedgerModule, { floating: true });
