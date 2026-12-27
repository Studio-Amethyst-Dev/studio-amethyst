import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, type ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { DEFAULT_RUNTIME_MODE } from "@t3tools/contracts/providerPolicy";
import { useNavigate } from "@tanstack/react-router";
import * as DateTime from "effect/DateTime";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { tickTextContent } from "../../lib/tickTextContent";
import { newMessageId, newThreadId } from "../../lib/utils";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { useQuietThreadShell, useThreadProjection } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import ChatMarkdown from "../ChatMarkdown";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useAccountName } from "../claudeAccounts/names";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { runTokens } from "../claudeUsage/MessageTokens";
import { formatClock } from "../claudeUsage/timing";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { SeatEditor } from "./SeatEditor";
import { type DuoSeat, useDuoStore } from "./store";

const ACTIVE = new Set(["queued", "preparing", "starting", "running", "waiting"]);
const SHOWN_MESSAGES = 6;

interface StageProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly isServerThread: boolean;
  readonly draftId?: DraftId;
}

/** One side of the Duo: its discussion, what it used and how long it has been answering. */
function Column(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: string | null;
  readonly seat: DuoSeat;
  readonly onKeep: () => void;
}) {
  const gt = useGT();
  const locale = useLocale();
  const accountName = useAccountName();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const entry = entries.find((item) => item.instanceId === props.seat.instanceId);
  const ref = props.threadId
    ? scopeThreadRef(props.environmentId, ThreadId.make(props.threadId))
    : null;
  const projection = useThreadProjection(ref)?.projection;
  const shell = useQuietThreadShell(ref);
  const run = projection?.runs.reduce<(typeof projection.runs)[number] | null>(
    (latest, item) => (!latest || item.ordinal > latest.ordinal ? item : latest),
    null,
  );
  const active = run ? ACTIVE.has(run.status) : false;
  const startMs = run ? DateTime.toEpochMillis(run.startedAt ?? run.requestedAt) : 0;
  const endMs = run?.completedAt ? DateTime.toEpochMillis(run.completedAt) : null;
  const tokens = projection && run ? runTokens(projection, run.id) : 0;
  const asking = projection?.runtimeRequests.some((request) => request.status === "pending");
  const messages = projection?.messages.slice(-SHOWN_MESSAGES) ?? [];
  return (
    <section className="flex min-h-0 min-w-72 flex-1 flex-col rounded-lg border bg-card">
      <header className="flex flex-wrap items-center gap-2 border-b px-2 py-1 text-xs">
        {entry ? (
          <ProviderInstanceIcon
            driverKind={entry.driverKind}
            displayName={entry.displayName}
            accentColor={entry.accentColor}
            className="size-4"
          />
        ) : null}
        <span className="min-w-0 flex-1 truncate font-medium">
          {entry ? `${accountName(entry, entries)} · ${props.seat.model}` : gt`Choose an AI`}
        </span>
        <span className="tabular-nums">
          {gt`${{ count: new Intl.NumberFormat(locale).format(tokens) }} tokens`}
        </span>
        {!run ? (
          <span className="tabular-nums">00:00:00</span>
        ) : active ? (
          <span
            key={run.id}
            className="tabular-nums"
            ref={tickTextContent((now) => formatClock(now - startMs), true)}
          />
        ) : (
          <span className="tabular-nums">{formatClock((endMs ?? startMs) - startMs)}</span>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-2 text-sm">
        {messages.length === 0 ? (
          <p className="text-muted-foreground text-xs">{gt`Waiting for your message.`}</p>
        ) : (
          messages.map((message) =>
            message.role === "user" ? (
              <p
                key={message.id}
                className="my-2 whitespace-pre-wrap break-words rounded-md bg-muted p-2 select-text"
              >
                {message.text}
              </p>
            ) : (
              <ChatMarkdown
                key={message.id}
                text={message.text}
                cwd={undefined}
                environmentId={props.environmentId}
                isStreaming={active}
              />
            ),
          )
        )}
        {run?.status === "failed" ? (
          <p className="text-destructive-foreground text-xs">
            {shell?.runtime?.lastError ?? gt`This answer failed.`}
          </p>
        ) : null}
        {asking ? (
          <p className="text-warning-foreground text-xs">
            {gt`This AI is waiting for your answer. Keep this response to reply to it.`}
          </p>
        ) : null}
      </div>
      <footer className="border-t p-2">
        <Button type="button" size="xs" disabled={!props.threadId} onClick={props.onKeep}>
          {gt`Keep this response`}
        </Button>
      </footer>
    </section>
  );
}

/** Covers the discussion while Duo is on: one message, several AIs side by side. */
function DuoStageContent(props: StageProps & { readonly stageKey: string }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [duo, setDuo] = useDuoStore();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const baseRef = scopeThreadRef(props.environmentId, props.threadId);
  const base = useThreadProjection(props.isServerThread ? baseRef : null)?.projection;
  const shell = useQuietThreadShell(props.isServerThread ? baseRef : null);
  const draft = useComposerDraftStore((store) =>
    props.draftId ? store.getDraftSession(props.draftId) : null,
  );
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const fork = useOrchestrationCommand(threadEnvironment.forkFromRun, { reportFailure: false });

  const group = duo.groups[props.stageKey] ?? {};
  // The open discussion answers for the first AI that has no thread of its own yet.
  const baseTaken = duo.seats.some((seat) => group[seat.id] === props.threadId);
  const baseSeat =
    props.isServerThread && !baseTaken ? duo.seats.find((seat) => !group[seat.id])?.id : undefined;
  const threadOf = (seat: DuoSeat) =>
    group[seat.id] ?? (seat.id === baseSeat ? props.threadId : null);
  const ready = duo.seats.every((seat) => seat.instanceId && seat.model);

  const send = async () => {
    const message = text.trim();
    if (!message || !ready || sending) return;
    setSending(true);
    const runtimeMode = shell?.runtimeMode ?? draft?.runtimeMode ?? DEFAULT_RUNTIME_MODE;
    const stableRun = base?.runs.findLast((run) => run.status === "completed");
    // Branches are cut before anything is sent, so none of them already holds the message.
    const plans = [];
    for (const seat of duo.seats) {
      const existing = threadOf(seat);
      if (existing) {
        plans.push({ seat, threadId: ThreadId.make(existing), create: false });
        continue;
      }
      const threadId = newThreadId();
      let create = true;
      if (stableRun) {
        const forked = await fork({
          environmentId: props.environmentId,
          input: { sourceThreadId: props.threadId, targetThreadId: threadId, runId: stableRun.id },
        });
        create = forked._tag === "Failure";
      }
      plans.push({ seat, threadId, create });
    }
    const results = await Promise.all(
      plans.map(async ({ seat, threadId, create }) => {
        const modelSelection = {
          instanceId: ProviderInstanceId.make(seat.instanceId),
          model: seat.model,
        };
        const result = await startTurn({
          environmentId: props.environmentId,
          input: {
            threadId,
            message: { messageId: newMessageId(), role: "user", text: message, attachments: [] },
            modelSelection,
            runtimeMode,
            interactionMode: DEFAULT_INTERACTION_MODE,
            ...(create
              ? {
                  titleSeed: message.slice(0, 80),
                  bootstrap: {
                    createThread: {
                      projectId: props.projectId,
                      title: gt`Duo · ${{ model: seat.model }}`,
                      modelSelection,
                      runtimeMode,
                      interactionMode: DEFAULT_INTERACTION_MODE,
                      branch: null,
                      worktreePath: null,
                      createdAt: new Date().toISOString(),
                    },
                  },
                }
              : {}),
          },
        });
        return { seat, threadId, sent: result._tag !== "Failure" };
      }),
    );
    const delivered = results.filter((result) => result.sent);
    setDuo((current) => ({
      ...current,
      groups: {
        ...current.groups,
        [props.stageKey]: {
          ...current.groups[props.stageKey],
          ...Object.fromEntries(delivered.map((result) => [result.seat.id, result.threadId])),
        },
      },
    }));
    setSending(false);
    if (delivered.length === results.length) setText("");
    else toastManager.add({ type: "error", title: gt`Some AIs did not receive the message.` });
  };

  const exit = () =>
    setDuo((current) => ({ ...current, open: { ...current.open, [props.stageKey]: false } }));
  const keep = (threadId: string) => {
    exit();
    const ref = scopeThreadRef(props.environmentId, ThreadId.make(threadId));
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };

  return (
    <div className="absolute inset-0 z-30 flex flex-col gap-2 bg-background p-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium text-primary text-sm">{gt`Multi-AI Duo mode`}</span>
        <Button
          type="button"
          size="xs"
          variant={choosing || !ready ? "secondary" : "outline"}
          aria-expanded={choosing || !ready}
          onClick={() => setChoosing(!choosing)}
        >
          {gt`Choose the AIs`}
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={exit}>
          {gt`Leave Duo`}
        </Button>
      </div>
      {choosing || !ready ? (
        <div className="max-h-1/2 shrink-0 overflow-y-auto">
          <SeatEditor />
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto">
        {duo.seats.map((seat) => {
          const threadId = threadOf(seat);
          return (
            <Column
              key={seat.id}
              environmentId={props.environmentId}
              threadId={threadId}
              seat={seat}
              onKeep={() => threadId && keep(threadId)}
            />
          );
        })}
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Textarea
          rows={2}
          autoFocus
          aria-label={gt`Message for every AI`}
          placeholder={gt`Message for every AI`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void send();
          }}
        />
        <Button type="submit" size="sm" disabled={!ready || sending || text.trim() === ""}>
          {gt`Send to all`}
        </Button>
      </form>
    </div>
  );
}

function DuoStageModule(props: StageProps) {
  const [duo] = useDuoStore();
  const key = scopedThreadKey(scopeThreadRef(props.environmentId, props.threadId));
  return duo.open[key] ? <DuoStageContent key={key} stageKey={key} {...props} /> : null;
}

export const DuoStage = studioModule("DuoStage", DuoStageModule);
