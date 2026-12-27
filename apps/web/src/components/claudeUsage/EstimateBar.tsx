import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { scopedThreadKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { StudioTokenBackend, StudioTokenCount } from "@t3tools/contracts/studio";
import { useAtomValue } from "@effect/atom-react";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import * as DateTime from "effect/DateTime";
import { useGT, useLocale } from "gt-react";
import { CalculatorIcon } from "lucide-react";
import { createContext, use, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { readProject, useQuietThreadProjection } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { projectEnvironment } from "../../state/projects";
import { primaryServerProvidersAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { MemoryActions, MemoryBadge, useMemoryState } from "../claudeMemory/MemoryStatus";
import { planTokenSaving } from "../claudeSaver/plan";
import { effectiveSaver, type SaverScope, useSaverStore } from "../claudeSaver/saver";
import { TokenSaverControls } from "../claudeSaver/TokenSaverControls";
import { SkillsButton } from "../claudeSkills/SkillsButton";
import { useSkillLibrary } from "../claudeSkills/useSkillLibrary";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { backendForDriver, type Effort, effortOf, predictTurn, SESSION_OVERHEAD } from "./engine";
import { complexityOf, imageTokens, textTokens } from "./estimate";
import { LimitImpact } from "./LimitImpact";
import { formatClock, useModelSpeeds, useReplyDurations } from "./timing";

/** The strip above the prompt where the estimate is drawn. */
export const EstimateSlotContext = createContext<HTMLElement | null>(null);

/** Averages the replies this thread holds for the model, and remembers them for new threads. */
function useMeasuredSpeed(threadRef: ScopedThreadRef | null, model: string, effort: Effort) {
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const [speeds, setSpeeds] = useModelSpeeds();
  const [durations, setDurations] = useReplyDurations();
  // The reasoning header counts down from the average reply.
  const times = (projection?.runs ?? []).flatMap((run) =>
    run.modelSelection.model === model &&
    run.status === "completed" &&
    run.startedAt &&
    run.completedAt
      ? [DateTime.toEpochMillis(run.completedAt) - DateTime.toEpochMillis(run.startedAt)]
      : [],
  );
  const average =
    times.length > 0 ? Math.round(times.reduce((sum, time) => sum + time, 0) / times.length) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers the average in localStorage for new threads
  useEffect(() => {
    if (average !== null && durations[model] !== average) {
      setDurations((current) => ({ ...current, [model]: average }));
    }
  }, [average, durations, model, setDurations]);
  let seconds = 0;
  let tokens = 0;
  let replies = 0;
  let reasoning = 0;
  let thinking = 0;
  for (const turn of projection?.providerTurns ?? []) {
    const output = turn.turnTokenUsage?.outputTokens ?? turn.tokenUsage?.outputTokens;
    if (!output || !turn.startedAt || !turn.completedAt || turn.status !== "completed") continue;
    const runId = projection!.attempts.find((attempt) => attempt.id === turn.runAttemptId)?.runId;
    const run = projection!.runs.find((candidate) => candidate.id === runId);
    if (run?.modelSelection.model !== model) continue;
    seconds +=
      (DateTime.toEpochMillis(turn.completedAt) - DateTime.toEpochMillis(turn.startedAt)) / 1000;
    tokens += output;
    replies += 1;
    const thought = turn.turnTokenUsage?.reasoningTokens ?? turn.tokenUsage?.reasoningOutputTokens;
    // Only replies at the level now chosen say how much it thinks.
    if (thought && effortOfRun(run.modelSelection.options) === effort) {
      reasoning += thought;
      thinking += 1;
    }
  }
  const tokensPerSecond = seconds > 0 ? Math.round((tokens / seconds) * 10) / 10 : 0;
  const measuredReasoning = thinking > 0 ? Math.round(reasoning / thinking) : undefined;
  // What is written, thinking aside.
  const outputTokens =
    replies > 0 ? Math.max(1, Math.round(tokens / replies) - (measuredReasoning ?? 0)) : 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers the measured speed in localStorage for new threads
  useEffect(() => {
    const saved = speeds[model];
    if (
      tokensPerSecond > 0 &&
      (saved?.tokensPerSecond !== tokensPerSecond || saved.outputTokens !== outputTokens)
    ) {
      setSpeeds((current) => ({ ...current, [model]: { tokensPerSecond, outputTokens } }));
    }
  }, [model, tokensPerSecond, outputTokens, speeds, setSpeeds]);
  return {
    measured: tokensPerSecond > 0 ? { tokensPerSecond, outputTokens } : speeds[model],
    measuredReasoning,
  };
}

const effortOfRun = (options: Parameters<typeof effortOf>[0]) => effortOf(options, "claude");

interface Result {
  /** What the request was when it was counted. */
  readonly key: string;
  readonly prompt: string;
  /** Prompt, files and the context resent with them. */
  readonly input: number;
  readonly reasoning: number;
  readonly output: number | null;
  readonly effort: Effort;
  readonly seconds: number | null;
  readonly backend: StudioTokenBackend;
  readonly method: StudioTokenCount["method"] | "rough";
  readonly contextWindow: number | undefined;
  readonly model: string;
  readonly skipped: number;
  /** What the token saver keeps out of this request. */
  readonly saved: number;
  /** Tokens as a limit counts them: resent history weighs little. */
  readonly billedInput: number;
}

/** Sending, or rewriting more than a small part of the text, makes a count out of date. */
const stillCounts = (result: Result, key: string, prompt: string) =>
  result.key === key &&
  Math.abs(prompt.length - result.prompt.length) <= Math.max(20, result.prompt.length * 0.15) &&
  prompt.startsWith(result.prompt.slice(0, 40));

function Calculate(props: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly draftTarget: ScopedThreadRef | DraftId;
  readonly model: string;
  readonly scope: SaverScope;
  readonly cwd: string | undefined;
  readonly projectId: string | undefined;
}) {
  const gt = useGT();
  const locale = useLocale();
  const draft = useComposerDraftStore((store) => store.getComposerDraft(props.draftTarget));
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const { skills } = useSkillLibrary(props.environmentId);
  const [saver] = useSaverStore();
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, { reportFailure: false });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const prompt = draft?.prompt ?? "";
  const images = draft?.images ?? [];
  const files = draft?.files ?? [];
  const contexts = draft?.terminalContexts ?? [];
  const selection =
    (draft?.activeProvider ? draft.modelSelectionByProvider[draft.activeProvider] : undefined) ??
    projection?.thread.modelSelection;
  const providers = useAtomValue(primaryServerProvidersAtom);
  const driver =
    providers.find((entry) => entry.instanceId === selection?.instanceId)?.driver ?? "";
  const effort = effortOf(selection?.options, backendForDriver(driver));
  const speed = useMeasuredSpeed(props.threadRef, props.model, effort);
  const countTokens = useAtomCommand(serverEnvironment.studioCountTokens, {
    reportFailure: false,
  });
  const mentions = collectComposerInlineTokens(`${prompt} `).flatMap((token) =>
    token.type === "mention" ? [token.value] : [],
  );
  const key = [
    props.threadRef ? scopedThreadKey(props.threadRef) : String(props.draftTarget),
    props.model,
    effort,
    String(selection?.instanceId),
    ...mentions,
    ...[...images, ...files, ...contexts].map((item) => item.id),
    String(effectiveSaver(saver, props.scope).enabled),
  ].join("\n");
  const empty =
    prompt.trim() === "" && images.length === 0 && files.length === 0 && contexts.length === 0;

  const calculate = async () => {
    setBusy(true);
    let skipped = 0;
    // Text is counted in one go by the connector's method; the rest is sized here.
    const texts = [prompt, ...contexts.map((context) => context.text)];
    let attached = 0;
    for (const path of new Set(mentions)) {
      const read =
        props.cwd === undefined
          ? null
          : await readFile({
              environmentId: props.environmentId,
              input: { cwd: props.cwd, relativePath: path, allowMissing: true },
            });
      if (read?._tag !== "Success" || read.value.exists === false) {
        skipped += 1;
        continue;
      }
      // A file cut short by the server is counted by its size.
      if (read.value.truncated) attached += Math.ceil(read.value.byteLength / 3.8);
      else texts.push(read.value.contents);
    }
    for (const image of images) {
      try {
        const bitmap = await createImageBitmap(image.file);
        attached += imageTokens(bitmap.width, bitmap.height);
        bitmap.close();
      } catch {
        attached += imageTokens(1_092, 1_092);
      }
    }
    for (const { file } of files) {
      if (file && /^text\/|json|xml|yaml|javascript|csv/.test(file.type) && file.size < 2_000_000) {
        texts.push(await file.text());
      } else {
        skipped += 1;
      }
    }

    // A running conversation already holds the enabled skills; a new one is sent them all.
    const sendsAll = (projection?.runs.length ?? 0) === 0;
    for (const skill of skills) {
      if (skill.projectId !== undefined && skill.projectId !== props.projectId) continue;
      const asked = new RegExp(`(^|\\s)/${skill.name}(?=$|\\s|[.,;:!?)])`).test(prompt);
      if (asked || (sendsAll && skill.enabled)) {
        texts.push(`${skill.description}\n${skill.instructions}`);
      }
    }

    let history =
      projection?.providerTurns.findLast((turn) => turn.tokenUsage)?.tokenUsage?.usedTokens ?? 0;
    let savedTokens = 0;
    if (props.threadRef) {
      const plan = planTokenSaving({
        threadRef: props.threadRef,
        projectKey: props.scope.projectKey,
        text: prompt,
        canStartFresh: true,
      });
      // With the saver about to restart the session, only its short memory is resent.
      history = plan.freshSession ? 0 : history;
      texts.push(plan.prefix);
      savedTokens = Math.max(0, Math.round(plan.savedTokens));
    }

    const text = texts.filter(Boolean).join("\n\n");
    const instanceId = selection?.instanceId;
    const counted =
      instanceId === undefined || text.length > 2_000_000
        ? null
        : await countTokens({
            environmentId: props.environmentId,
            input: { instanceId, model: props.model, text },
          });
    const count = counted?._tag === "Success" ? counted.value : null;
    const backend = count?.backend ?? backendForDriver(driver);
    attached += count?.tokens ?? textTokens(text);
    // A new session is also sent the agent's own instructions and tools.
    const overhead = history === 0 ? SESSION_OVERHEAD[backend] : 0;
    const input = history + attached + overhead;
    const turn = predictTurn({
      backend,
      effort,
      complexity: complexityOf(prompt),
      ...speed,
      inputTokens: input,
    });
    setResult({
      key,
      prompt,
      input,
      ...turn,
      effort,
      backend,
      method: count?.method ?? "rough",
      contextWindow: count?.contextWindow,
      model: props.model,
      skipped,
      saved: savedTokens,
      billedInput: Math.round(attached + overhead + history / 10),
    });
    setBusy(false);
  };

  const number = new Intl.NumberFormat(locale);
  const method = (name: Result["method"]) =>
    name === "service"
      ? gt`Counted by the model's own service`
      : name === "tokenizer"
        ? gt`Counted with OpenAI's o200k_base tokenizer`
        : gt`Estimated with a calibrated tokenizer`;
  const shown = result && stillCounts(result, key, prompt) ? result : null;
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      {shown ? (
        <span role="status" data-estimate="">
          <span data-tip={method(shown.method)}>
            {gt`~${{ total: number.format(shown.input + shown.reasoning + (shown.output ?? 0)) }} tokens engaged`}
          </span>{" "}
          {gt`(Input + context: ${{ input: number.format(shown.input) }} · Thinking (${{ level: shown.effort }}): ${{ reasoning: number.format(shown.reasoning) }} · Expected output: ${{ output: shown.output === null ? "?" : number.format(shown.output) }})`}{" "}
          {gt`(Saved: ~${{ saved: number.format(shown.saved) }} tokens)`}
          {shown.contextWindow === undefined
            ? ""
            : ` · ${gt`Context window: ${{ size: number.format(shown.contextWindow) }}`}`}
          {" · "}
          {shown.seconds === null
            ? gt`Estimated time: unknown until this model has answered`
            : gt`Estimated time: ~${{ time: formatClock(shown.seconds * 1000) }}`}
          {" · "}
          <LimitImpact
            instanceId={selection?.instanceId}
            request={{
              id: `${shown.key}\n${shown.prompt}`,
              model: shown.model,
              input: shown.billedInput,
              generated: shown.reasoning + (shown.output ?? 0),
              local: shown.backend === "ollama",
            }}
          />
          {shown.skipped > 0 ? ` · ${gt`${{ count: shown.skipped }} not counted`}` : ""}
        </span>
      ) : null}
      <Button
        type="button"
        size="xs"
        data-feature="estimate"
        disabled={empty || busy}
        onClick={() => void calculate()}
      >
        {busy ? <Spinner aria-label={gt`Working…`} /> : <CalculatorIcon />}
        {gt`Calculate tokens & time`}
      </Button>
    </span>
  );
}

function EstimateBarModule(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly draftTarget: ScopedThreadRef | DraftId | null;
  readonly model: string;
}) {
  const gt = useGT();
  const locale = useLocale();
  const slot = use(EstimateSlotContext);
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const [saver] = useSaverStore();
  const session = useComposerDraftStore((store) =>
    typeof props.draftTarget === "string" ? store.getDraftSession(props.draftTarget) : null,
  );
  const primary = usePrimaryEnvironmentId();
  const threadKey = props.threadRef ? scopedThreadKey(props.threadRef) : null;
  const environmentId = props.threadRef?.environmentId ?? session?.environmentId ?? primary;
  const projectId = projection?.thread.projectId ?? session?.projectId;
  const projectKey = environmentId !== null && projectId ? `${environmentId}:${projectId}` : null;
  const scope = { projectKey, threadKey };
  const saved = threadKey === null ? 0 : (saver.saved[threadKey] ?? 0);

  if (!slot || environmentId === null) return null;
  const project = projectId ? readProject(scopeProjectRef(environmentId, projectId)) : null;
  return createPortal(
    <div className="pointer-events-auto flex flex-col gap-1 px-3 pb-1 text-muted-foreground text-xs tabular-nums">
      {effectiveSaver(saver, scope).enabled ? (
        <MemoryWarning environmentId={environmentId} scope={scope} />
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <SkillsButton />
        <TokenSaverControls scope={scope} environmentId={environmentId} />
        {saved > 0 ? (
          <span className="text-success-foreground">
            {gt`Saved in this discussion: ~${{ tokens: new Intl.NumberFormat(locale).format(saved) }} tokens`}
          </span>
        ) : null}
        {props.draftTarget ? (
          <Calculate
            environmentId={environmentId}
            threadRef={props.threadRef}
            draftTarget={props.draftTarget}
            model={props.model}
            scope={scope}
            cwd={projection?.thread.worktreePath ?? project?.workspaceRoot}
            projectId={projectId}
          />
        ) : null}
      </div>
    </div>,
    slot,
  );
}

/** Shown while the saver is on with no engine to keep the conversation's memory for free. */
function MemoryWarning({
  environmentId,
  scope,
}: {
  readonly environmentId: EnvironmentId;
  readonly scope: SaverScope;
}) {
  const state = useMemoryState(environmentId);
  if (state.local || state.cloud) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/8 px-2 py-1"
    >
      <MemoryBadge environmentId={environmentId} />
      <MemoryActions environmentId={environmentId} scope={scope} />
    </div>
  );
}

export const EstimateBar = studioModule("EstimateBar", EstimateBarModule);
