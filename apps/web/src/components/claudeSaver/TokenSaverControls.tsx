import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { MemoryActions, MemoryBadge } from "../claudeMemory/MemoryStatus";
import { useStudioSettings, writeStudioSettings } from "../claudeSettings/studioSettings";
import {
  applyToProject,
  cheapModel,
  effectiveSaver,
  type SaverScope,
  type SaverSettings,
  useSaverStore,
  writeSaver,
} from "./saver";

type MethodId = "compaction" | "tools" | "window" | "routing" | "cache";

/** Green on, red off. `locked` is a state T3 Code cannot change. */
function Toggle(props: {
  readonly checked: boolean;
  readonly locked?: boolean;
  readonly label: string;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      disabled={props.locked}
      data-saver-switch=""
      onClick={(event) => {
        event.stopPropagation();
        props.onChange(!props.checked);
      }}
    >
      <span />
    </button>
  );
}

function NumberSetting(props: {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly step: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-muted-foreground text-xs">
      {props.label}
      <Input
        size="sm"
        type="number"
        min={props.min}
        step={props.step}
        value={props.value}
        onChange={(event) => {
          const value = event.target.valueAsNumber;
          if (Number.isFinite(value) && value >= props.min) props.onChange(value);
        }}
      />
    </label>
  );
}

function TokenSaverControlsModule({
  scope,
  environmentId,
}: {
  readonly scope: SaverScope;
  readonly environmentId: EnvironmentId;
}) {
  const gt = useGT();
  const [store, setStore] = useSaverStore();
  const studio = useStudioSettings();
  const settings = effectiveSaver(store, scope, studio);
  const [explained, setExplained] = useState<MethodId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const providers = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const models = providers.flatMap((entry) =>
    entry.enabled
      ? entry.models.map((model) => ({
          instanceId: entry.instanceId,
          model: model.slug,
          label: `${entry.displayName} · ${model.name}`,
        }))
      : [],
  );
  const set = (patch: Partial<SaverSettings>) =>
    setStore((current) => writeSaver(current, scope, patch));
  const setRouting = (routing: boolean) =>
    set({ routing, routingModel: settings.routingModel ?? cheapModel(models) });

  const methods: ReadonlyArray<{
    readonly id: MethodId;
    readonly title: string;
    readonly summary: string;
    readonly checked: boolean;
    readonly locked?: boolean;
    readonly onChange: (checked: boolean) => void;
    readonly what: string;
    readonly how: string;
  }> = [
    {
      id: "compaction",
      title: gt`Background compaction`,
      summary: gt`Summarises old exchanges past a context threshold.`,
      checked: settings.compaction,
      onChange: (compaction) => set({ compaction }),
      what: gt`A long conversation is replaced by the provider's own summary, so each later turn resends much less. The AI keeps the gist but loses exact wording of old messages. Best for long working sessions.`,
      how: gt`When a reply finishes and the context is above the threshold, T3 Code sends the provider's Compact command. It runs while this thread is open. The provider chooses the model that writes the summary and what it keeps, and that call itself uses tokens. It is skipped while the sliding window is on.`,
    },
    {
      id: "tools",
      title: gt`Old tool result clearing`,
      summary: gt`Not available: the agent owns its history.`,
      checked: false,
      locked: true,
      onChange: () => {},
      what: gt`It would replace long file reads and build logs from older turns with short references.`,
      how: gt`T3 Code cannot do this. Claude Code, Codex and the other agents keep their conversation themselves and offer no way to edit past tool results. Background compaction removes them as part of its summary. A handoff to another provider already sends commands shortened and tool results left out.`,
    },
    {
      id: "window",
      title: gt`Sliding window with memory`,
      summary: gt`Restarts with the last messages past the threshold.`,
      checked: settings.window,
      onChange: (window) => set({ window }),
      what: gt`Only the most recent messages and the list of changed files are carried into a new session. This saves the most, and the AI forgets everything else, including decisions made earlier. Best when the current task no longer depends on the past.`,
      how: gt`On your next message above the threshold, T3 Code starts a fresh session, as /clear does, and puts the recent messages (shortened) and changed files in front of your text. No model writes a summary. Your thread and its history stay visible to you.`,
    },
    {
      id: "routing",
      title: gt`Sub-task model routing`,
      summary: gt`Asks the agent to delegate reads to a cheaper model.`,
      checked: settings.routing,
      onChange: setRouting,
      what: gt`File searches, large reads and summaries run on a cheaper model, and only the conclusion enters the main conversation. Savings depend on the agent actually delegating, so they are not counted.`,
      how: gt`T3 Code adds one instruction to the conversation asking the agent to use its delegate_task tool with the model below. It is a request the agent may ignore, and it needs T3 Code's tools to be available to it.`,
    },
    {
      id: "cache",
      title: gt`Prompt cache protection`,
      summary: gt`Always on: T3 Code only adds after the prefix.`,
      checked: true,
      locked: true,
      onChange: () => {},
      what: gt`Providers charge less for a beginning of context they have already seen. Keeping it unchanged keeps those discounts.`,
      how: gt`The system instructions and tools belong to the agent. T3 Code never rewrites them: it adds skills and notes after what was already sent, once, in a fixed order. There is nothing to switch. Changing the model or effort mid conversation is what usually resets the cache.`,
    },
  ];
  const open = methods.find((method) => method.id === explained);

  return (
    <span data-feature="saver" className="pointer-events-auto me-auto flex items-center gap-1.5">
      <Toggle
        checked={settings.enabled}
        label={gt`Token saver`}
        onChange={(enabled) => set({ enabled })}
      />
      <span>{settings.enabled ? gt`Token saver: ON` : gt`Token saver: OFF`}</span>
      <Menu open={menuOpen} onOpenChange={setMenuOpen}>
        <MenuTrigger
          render={
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              data-tip={gt`Saving methods`}
              aria-label={gt`Saving methods`}
            />
          }
        >
          <ChevronDownIcon />
        </MenuTrigger>
        <MenuPopup align="start">
          <div className="flex w-80 flex-col gap-1 p-1">
            <div className="flex flex-col gap-1.5 border-b px-1.5 pb-2">
              <MemoryBadge environmentId={environmentId} />
              <MemoryActions environmentId={environmentId} scope={scope} />
            </div>
            {methods.map((method) => (
              <div key={method.id} className="flex items-start gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 rounded-sm px-1.5 py-1 text-start hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => {
                    setMenuOpen(false);
                    setExplained(method.id);
                  }}
                >
                  <span className="block font-medium text-sm">{method.title}</span>
                  <span className="block text-muted-foreground text-xs">{method.summary}</span>
                </button>
                <span className="pt-1.5">
                  <Toggle
                    checked={method.checked}
                    {...(method.locked ? { locked: true } : {})}
                    label={method.title}
                    onChange={method.onChange}
                  />
                </span>
              </div>
            ))}
            {scope.threadKey !== null && scope.projectKey !== null ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => setStore((current) => applyToProject(current, scope))}
              >
                {gt`Use these settings for the whole project`}
              </Button>
            ) : null}
          </div>
        </MenuPopup>
      </Menu>
      <Dialog open={open !== undefined} onOpenChange={(next) => !next && setExplained(null)}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{open?.title}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open ? (
              <div className="flex flex-col gap-3 text-sm">
                <section>
                  <h3 className="font-medium text-primary">{gt`What it does`}</h3>
                  <p>{open.what}</p>
                </section>
                <section>
                  <h3 className="font-medium text-primary">{gt`How it works`}</h3>
                  <p>{open.how}</p>
                </section>
                {open.id === "compaction" || open.id === "window" ? (
                  <NumberSetting
                    label={gt`Context threshold (tokens)`}
                    value={settings.threshold}
                    min={10_000}
                    step={10_000}
                    onChange={(threshold) => writeStudioSettings({ threshold })}
                  />
                ) : null}
                {open.id === "window" ? (
                  <NumberSetting
                    label={gt`Recent turns kept`}
                    value={studio.keptTurns}
                    min={1}
                    step={1}
                    onChange={(keptTurns) => writeStudioSettings({ keptTurns })}
                  />
                ) : null}
                {open.id === "routing" ? (
                  <label className="flex flex-col gap-1 text-muted-foreground text-xs">
                    {gt`Model for side tasks`}
                    <select
                      className="rounded-md border bg-popover px-2 py-1 text-foreground text-sm"
                      value={settings.routingModel ?? ""}
                      onChange={(event) => set({ routingModel: event.target.value || undefined })}
                    >
                      <option value="">{gt`None`}</option>
                      {models.map((option) => (
                        <option
                          key={`${option.instanceId} ${option.model}`}
                          value={`${option.instanceId} ${option.model}`}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </span>
  );
}

export const TokenSaverControls = studioModule("TokenSaverControls", TokenSaverControlsModule);
