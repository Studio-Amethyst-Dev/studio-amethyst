import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAccountName } from "../claudeAccounts/names";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useLocale } from "gt-react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClockIcon,
  EyeIcon,
  ListPlusIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { newMessageId, randomUUID } from "../../lib/utils";
import { tickTextContent } from "../../lib/tickTextContent";
import {
  deriveProviderInstanceEntries,
  getDefaultProviderInstanceModel,
} from "../../providerInstances";
import { useQuietThreadShell } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { DEFAULT_INTERACTION_MODE } from "../../types";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { AccountModelPicker } from "../claudeStartup/AccountModelPicker";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { type Cause, type Failure, type QueueItem, type ThreadQueue } from "./runner";
import { addPrompt, toggleDrawer, useAutoStore, useAutoView } from "./store";

function useCauseText() {
  const gt = useGT();
  return (cause: Cause) =>
    cause.kind === "tool-loop"
      ? gt`The same call was repeated without progress: ${{ call: cause.detail }}`
      : cause.kind === "text-loop"
        ? gt`The same text was repeated: ${{ text: cause.detail }}`
        : gt`No sign of activity for ${{ seconds: cause.detail }} seconds`;
}

/** The account and model one queued prompt runs on; none keeps the discussion's. */
function ItemTarget(props: {
  readonly item: QueueItem;
  readonly onChange: (selection: QueueItem["selection"]) => void;
}) {
  const gt = useGT();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const accountName = useAccountName();
  const [open, setOpen] = useState(false);
  const { selection } = props.item;
  const entry = entries.find((item) => item.instanceId === selection?.instanceId);
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        size="xs"
        variant="ghost"
        className="self-start"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {entry && selection
          ? `${accountName(entry, entries)} · ${selection.model}`
          : gt`Same account and model`}
      </Button>
      {open ? (
        <AccountModelPicker
          entries={entries}
          value={selection ?? { instanceId: "", model: "" }}
          onChange={(value) => props.onChange(value.instanceId ? value : undefined)}
        />
      ) : null}
    </div>
  );
}

/** Every prompt of the queue with where it stands, in full. */
function AllPrompts({ queue }: { readonly queue: ThreadQueue }) {
  const gt = useGT();
  const history = queue.history ?? [];
  const last = history.at(-1);
  const failed = new Set(queue.failures.map((failure) => failure.prompt));
  const rows = [
    ...history.map((item) => ({
      item,
      status: failed.has(item.text)
        ? gt`Failed`
        : item !== last || !queue.batch
          ? gt`Done ✓`
          : queue.paused
            ? gt`Stopped`
            : gt`Running…`,
    })),
    ...queue.items.map((item) => ({ item, status: gt`Waiting` })),
  ];
  return (
    <ol className="flex max-h-64 flex-col gap-1 overflow-y-auto">
      {rows.map(({ item, status }, index) => (
        <li key={item.id} className="rounded-md border px-2 py-1">
          <p className="flex justify-between gap-2 text-muted-foreground text-xs">
            <span>{gt`Automatic prompt ${{ number: index + 1 }}`}</span>
            <span>{status}</span>
          </p>
          <p className="whitespace-pre-wrap break-words text-sm select-text">{item.text}</p>
        </li>
      ))}
    </ol>
  );
}

function PromptList(props: {
  readonly threadKey: string;
  readonly queue: ThreadQueue;
  readonly onChange: (change: (queue: ThreadQueue) => ThreadQueue) => void;
}) {
  const gt = useGT();
  const { queue, onChange } = props;
  const move = (index: number, step: number) =>
    onChange((current) => {
      const items = [...current.items];
      const [item] = items.splice(index, 1);
      if (item) items.splice(index + step, 0, item);
      return { ...current, items };
    });
  const add = (
    <Button
      type="button"
      size="xs"
      variant="outline"
      className="self-start"
      onClick={() => onChange(addPrompt)}
    >
      <PlusIcon />
      {gt`Add a prompt`}
    </Button>
  );
  if (queue.items.length === 0) return add;
  return (
    <>
      <ol className="flex max-h-64 flex-col gap-2 overflow-y-auto">
        {queue.items.map((item, index) => {
          const name = gt`Automatic prompt ${{ number: index + 1 }}`;
          return (
            <li key={item.id} className="flex items-start gap-1">
              <div className="flex min-w-0 flex-1 flex-col">
                <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-muted-foreground text-xs">
                  {name}
                  <Textarea
                    aria-label={name}
                    data-auto-prompt={props.threadKey}
                    rows={2}
                    value={item.text}
                    onChange={(event) =>
                      onChange((current) => ({
                        ...current,
                        items: current.items.map((other) =>
                          other.id === item.id ? { ...other, text: event.target.value } : other,
                        ),
                      }))
                    }
                  />
                </label>
                <ItemTarget
                  item={item}
                  onChange={(selection) =>
                    onChange((current) => ({
                      ...current,
                      items: current.items.map((other) =>
                        other.id === item.id ? { ...other, selection } : other,
                      ),
                    }))
                  }
                />
              </div>
              <div className="flex flex-col pt-4">
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={index === 0}
                  data-tip={gt`Move up`}
                  aria-label={gt`Move up ${{ name }}`}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  disabled={index === queue.items.length - 1}
                  data-tip={gt`Move down`}
                  aria-label={gt`Move down ${{ name }}`}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDownIcon />
                </Button>
              </div>
              <div className="flex flex-col pt-4">
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  data-tip={gt`Add a prompt`}
                  aria-label={gt`Add a prompt after ${{ name }}`}
                  onClick={() => onChange((current) => addPrompt(current, index))}
                >
                  <PlusIcon />
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  data-tip={gt`Delete`}
                  aria-label={gt`Delete ${{ name }}`}
                  onClick={() =>
                    onChange((current) => ({
                      ...current,
                      items: current.items.filter((other) => other.id !== item.id),
                    }))
                  }
                >
                  <XIcon />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
      {add}
    </>
  );
}

function Countdown({ untilMs }: { readonly untilMs: number }) {
  const format = (nowMs: number) => {
    const total = Math.max(0, Math.floor((untilMs - nowMs) / 1000));
    const two = (value: number) => String(value).padStart(2, "0");
    return `${two(Math.floor(total / 3600))}:${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
  };
  return <span className="tabular-nums" ref={tickTextContent(format, true)} />;
}

function Report({ failures }: { readonly failures: ReadonlyArray<Failure> }) {
  const gt = useGT();
  const causeText = useCauseText();
  const report = [
    gt`Diagnosis of the automatic queue`,
    ...failures.map((failure, index) =>
      [
        `${index + 1}. ${causeText(failure.cause)}`,
        gt`Task asked: ${{ prompt: failure.prompt.slice(0, 500) }}`,
      ].join("\n"),
    ),
    gt`Suggested prompt: Redo the task above in small steps. Do not repeat the action described; if a step cannot finish, explain why and stop.`,
  ].join("\n\n");
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium text-sm">{gt`Diagnosis and correction prompt`}</p>
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs select-text">
        {report}
      </pre>
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="self-start"
        onClick={() => void navigator.clipboard.writeText(report)}
      >
        {gt`Copy`}
      </Button>
    </div>
  );
}

/** Above the prompt: the queue, and whatever is holding or has broken it. */
function QueueDrawerModule({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const { maxRetries } = useStudioSettings();
  const locale = useLocale();
  const causeText = useCauseText();
  const threadKey = scopedThreadKey(threadRef);
  const shell = useQuietThreadShell(threadRef);
  const { store, queueFor, update, setWatchdog } = useAutoStore();
  const queue = queueFor(threadKey);
  const open = useAutoView((view) => view.openThread === threadKey);
  const stalled = useAutoView((view) => view.stalled[threadKey]);
  const budgetResetMs = useAutoView((view) =>
    shell ? view.overBudget[shell.modelSelection.instanceId] : undefined,
  );
  const providers = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const accountName = useAccountName();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interrupt = useOrchestrationCommand(threadEnvironment.interruptTurn, {
    reportFailure: false,
  });
  const change = (next: (queue: ThreadQueue) => ThreadQueue) => update(threadKey, next);

  const quota =
    shell?.runtime?.status === "failed" && shell.runtime.lastErrorClass === "usage_limit";
  const resetMs = quota
    ? Date.parse(shell.runtime?.usageLimitResetAt ?? "") || null
    : (budgetResetMs ?? null);
  const limited = quota || budgetResetMs !== undefined;
  const entry = providers.find((item) => item.instanceId === shell?.modelSelection.instanceId);
  const failure = queue.failures.at(-1);
  const [showAll, setShowAll] = useState(false);
  const sentCount = queue.history?.length ?? 0;
  const queueDone = queue.items.length === 0;

  const runElsewhere = async (instanceId: (typeof providers)[number]["instanceId"]) => {
    if (!shell) return;
    const model = getDefaultProviderInstanceModel(
      providers.map((item) => item.snapshot),
      instanceId,
    );
    const runId = shell.latestRun?.runId;
    if (!model) return;
    const result = await startTurn({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        ...(quota && runId ? { manualContinuationOfRunId: runId } : {}),
        modelSelection: { instanceId, model },
        message: {
          messageId: newMessageId(),
          role: "user",
          text: quota ? "" : (queue.items[0]?.text ?? ""),
          attachments: [],
        },
        runtimeMode: shell.runtimeMode,
        interactionMode: DEFAULT_INTERACTION_MODE,
        dispatchMode: "start",
      },
    });
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: gt`Could not run on that account.` });
    } else if (!quota) {
      change((current) => ({ ...current, items: current.items.slice(1) }));
    }
  };

  if (!open && !limited && !stalled && queueDone && !failure && sentCount === 0) return null;
  return (
    <div className="pointer-events-auto mb-1 flex flex-col gap-2 rounded-lg border border-primary/35 bg-card p-2">
      <div className="flex items-center gap-2">
        <ClockIcon aria-hidden className="size-4 text-primary" />
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-start font-medium text-sm"
          aria-expanded={open || limited}
          onClick={() => toggleDrawer(threadKey)}
        >
          {gt`Automatic queue (${{ count: queue.items.length }})`}
        </button>
        {queue.attempts > 0 ? (
          <span className="text-warning-foreground text-xs">
            {gt`Attempt ${{ attempt: queue.attempts }}/${{ max: maxRetries }}`}
          </span>
        ) : null}
        <Button
          type="button"
          size="icon-xs"
          variant={showAll ? "secondary" : "ghost"}
          data-tip={gt`See every prompt`}
          aria-label={gt`See every prompt`}
          aria-pressed={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          <EyeIcon />
        </Button>
        {queue.paused ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => change((current) => ({ ...current, paused: false, armed: true }))}
          >
            {gt`Resume the queue`}
          </Button>
        ) : queue.items.length > 0 && !queue.armed ? (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => change((current) => ({ ...current, armed: true }))}
          >
            {gt`Start the queue`}
          </Button>
        ) : queue.items.length > 0 ? (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => change((current) => ({ ...current, paused: true }))}
          >
            {gt`Pause the queue`}
          </Button>
        ) : null}
      </div>

      {limited ? (
        <div className="flex flex-col gap-1 rounded-md border border-warning/50 p-2">
          <p className="text-sm">
            {resetMs
              ? gt`Limit reached with ${{ name: entry ? accountName(entry, providers) : (shell?.modelSelection.model ?? "") }} until ${{ date: new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(resetMs) }}`
              : gt`Limit reached with ${{ name: entry ? accountName(entry, providers) : (shell?.modelSelection.model ?? "") }}. The reset time is unknown.`}{" "}
            {resetMs ? <Countdown untilMs={resetMs} /> : null}
          </p>
          <Menu>
            <MenuTrigger
              render={<Button type="button" size="xs" variant="outline" className="self-start" />}
            >
              {gt`Run the queue now on another account`}
            </MenuTrigger>
            <MenuPopup align="start">
              {providers
                .filter((item) => item.enabled && item.instanceId !== entry?.instanceId)
                .map((item) => (
                  <MenuItem
                    key={item.instanceId}
                    onClick={() => void runElsewhere(item.instanceId)}
                  >
                    {PROVIDER_DISPLAY_NAMES[item.driverKind] ?? item.driverKind} ·{" "}
                    <ProviderInstanceIcon
                      driverKind={item.driverKind}
                      displayName={item.displayName}
                      accentColor={item.accentColor}
                      accountName={accountName(item, providers)}
                      className="size-4"
                    />
                    {accountName(item, providers)}
                  </MenuItem>
                ))}
            </MenuPopup>
          </Menu>
        </div>
      ) : null}

      {stalled ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/50 p-2">
          <p className="min-w-0 flex-1 text-sm">{causeText(stalled)}</p>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => {
              const runId = shell?.runtime?.activeRunId;
              if (!runId) return;
              change((current) => ({ ...current, interrupting: { runId, cause: stalled } }));
              void interrupt({
                environmentId: threadRef.environmentId,
                input: { threadId: threadRef.threadId, runId },
              });
            }}
          >
            {gt`Stop and retry`}
          </Button>
        </div>
      ) : null}

      {failure ? (
        <div className="flex flex-col gap-1 rounded-md border border-destructive/50 p-2">
          <p className="font-medium text-destructive-foreground text-sm">
            {gt`Task failed after ${{ count: maxRetries }} attempts`}
          </p>
          <p className="text-xs">{causeText(failure.cause)}</p>
          {queueDone ? <Report failures={queue.failures} /> : null}
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="self-start"
            onClick={() => change((current) => ({ ...current, failures: [] }))}
          >
            {gt`Dismiss`}
          </Button>
        </div>
      ) : null}

      {showAll ? (
        <>
          <AllPrompts queue={queue} />
          {sentCount > 0 ? (
            <Button
              type="button"
              size="xs"
              variant="ghost"
              className="self-start"
              onClick={() => change((current) => ({ ...current, history: [] }))}
            >
              {gt`Clear the history`}
            </Button>
          ) : null}
        </>
      ) : null}

      {open || limited ? (
        <>
          <PromptList threadKey={threadKey} queue={queue} onChange={change} />
          <div className="flex flex-wrap items-center gap-3 text-muted-foreground text-xs">
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={store.watchdog.enabled}
                onChange={(event) => setWatchdog({ enabled: event.target.checked })}
              />
              {gt`Loop and freeze watch`}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={store.watchdog.restartManual}
                onChange={(event) => setWatchdog({ restartManual: event.target.checked })}
              />
              {gt`Also restart my own messages when silent`}
            </label>
            <label className="flex items-center gap-1">
              {gt`Silence limit (s)`}
              <input
                type="number"
                min={15}
                className="w-16 rounded border bg-transparent px-1"
                value={store.watchdog.stallSeconds}
                onChange={(event) => {
                  const value = event.target.valueAsNumber;
                  if (value >= 15) setWatchdog({ stallSeconds: value });
                }}
              />
            </label>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Beside Send. */
function QueueButtonModule({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const threadKey = scopedThreadKey(threadRef);
  const { queueFor, update } = useAutoStore();
  const count = queueFor(threadKey).items.length;
  const hasText = useComposerDraftStore(
    (store) => (store.getComposerDraft(threadRef)?.prompt.trim() ?? "") !== "",
  );
  const enqueue = () => {
    const drafts = useComposerDraftStore.getState();
    const draft = drafts.getComposerDraft(threadRef);
    const text = draft?.prompt.trim();
    if (!text) return;
    const provider = draft?.activeProvider;
    const selection = provider ? draft?.modelSelectionByProvider[provider] : undefined;
    update(threadKey, (queue) => ({
      ...queue,
      items: [
        ...queue.items.filter((item) => item.text.trim() !== ""),
        {
          id: randomUUID(),
          text,
          ...(selection
            ? { selection: { instanceId: selection.instanceId, model: selection.model } }
            : {}),
        },
      ],
    }));
    drafts.setPrompt(threadRef, "");
  };
  return (
    <>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        disabled={!hasText}
        data-tip={gt`+ Add to the queue`}
        aria-label={gt`+ Add to the queue`}
        onClick={enqueue}
      >
        <ListPlusIcon />
      </Button>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        data-tip={gt`Prompt queue`}
        aria-label={gt`Add to the automatic queue`}
        data-feature="queue"
        onClick={() => {
          if (count === 0) update(threadKey, addPrompt);
          toggleDrawer(threadKey);
        }}
      >
        <ClockIcon />
      </Button>
    </>
  );
}

export const QueueButton = studioModule("QueueButton", QueueButtonModule);
export const QueueDrawer = studioModule("QueueDrawer", QueueDrawerModule);
