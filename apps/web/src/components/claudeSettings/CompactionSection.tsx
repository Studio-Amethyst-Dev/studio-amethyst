import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { TextGeneratorConfig } from "@t3tools/contracts/settings";
import { useGT, useMessages } from "gt-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useState } from "react";

import { usePrimarySettings, useUpdatePrimarySettings } from "../../hooks/useSettings";
import { useProjects } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useTextGeneratorModels } from "../../textGenerators";
import { useCloudSyncStore } from "../claudeMemory/cloudSyncStore";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Group, Hint, NumberField, SelectField } from "./fields";
import {
  STUDIO_RANGES,
  type StudioSettings,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

/** A model API Studio can set up itself, with where its key is made. */
interface Api {
  readonly id: string;
  readonly label: string;
  readonly kind: TextGeneratorConfig["kind"];
  readonly baseUrl: string;
  /** Recognises a generator the user already added for this service. */
  readonly host: string;
  readonly keyPage?: string;
}

type FreeSource = StudioSettings["summarySource"];

// oxlint-disable t3code/no-untranslated-copy -- product names
const FREE_APIS: Record<FreeSource, Api> = {
  ollama: {
    id: "studio-ollama",
    label: "Ollama",
    kind: "openaiCompatible",
    baseUrl: "http://127.0.0.1:11434/v1",
    host: ":11434",
  },
  openrouter: {
    id: "studio-openrouter",
    label: "OpenRouter",
    kind: "openaiCompatible",
    baseUrl: "https://openrouter.ai/api/v1",
    host: "openrouter.ai",
    keyPage: "https://openrouter.ai/keys",
  },
  gemini: {
    id: "studio-gemini",
    label: "Google Gemini",
    kind: "openaiCompatible",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    host: "generativelanguage.googleapis.com",
    keyPage: "https://aistudio.google.com/apikey",
  },
};

const PAID_APIS: ReadonlyArray<Api> = [
  {
    id: "studio-anthropic",
    label: "Claude (Anthropic)",
    kind: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    host: "api.anthropic.com",
    keyPage: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "studio-openai",
    label: "OpenAI",
    kind: "openaiCompatible",
    baseUrl: "https://api.openai.com/v1",
    host: "api.openai.com",
    keyPage: "https://platform.openai.com/api-keys",
  },
];

// oxlint-enable t3code/no-untranslated-copy

/** The models offered for each engine. */
const isFreeModel = (source: FreeSource, model: string) =>
  source === "openrouter"
    ? model.endsWith(":free")
    : source === "gemini"
      ? /flash|lite/i.test(model)
      : true;
const isFastModel = (model: string) => /haiku|mini|flash|lite|nano/i.test(model);

type Generators = ReadonlyArray<readonly [ProviderInstanceId, TextGeneratorConfig]>;

function Status({
  ready,
  label,
}: {
  readonly ready: boolean;
  readonly label?: string | undefined;
}) {
  const gt = useGT();
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 font-medium text-xs ${
        ready ? "bg-success/16 text-success-foreground" : "bg-warning/16 text-warning-foreground"
      }`}
    >
      {label ?? (ready ? gt`Connected ✓` : gt`Not connected`)}
    </span>
  );
}

function Choice(props: {
  readonly title: string;
  readonly detail: string;
  readonly checked: boolean;
  readonly ready: boolean;
  /** Replaces the connection badge. */
  readonly status?: string;
  readonly onSelect: () => void;
  readonly onConnect?: (() => void) | undefined;
}) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap items-start gap-2">
      <label className="flex min-w-0 flex-1 items-start gap-2">
        <input
          type="radio"
          name="studio-compaction-engine"
          className="mt-1 accent-primary"
          checked={props.checked}
          onChange={props.onSelect}
        />
        <span className="min-w-0">
          <span className="block font-medium">{props.title}</span>
          <Hint>{props.detail}</Hint>
        </span>
      </label>
      <Status ready={props.ready} label={props.status} />
      {props.onConnect ? (
        <Button type="button" size="xs" variant="outline" onClick={props.onConnect}>
          {gt`Connect now`}
        </Button>
      ) : null}
    </div>
  );
}

/** Saves a key for one of the known APIs, which makes it a text generator of this machine. */
function KeyForm({ api }: { readonly api: Api }) {
  const gt = useGT();
  const save = useUpdatePrimarySettings();
  const [key, setKey] = useState("");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save({
          textGenerators: {
            [ProviderInstanceId.make(api.id)]: {
              kind: api.kind,
              label: api.label,
              baseUrl: api.baseUrl,
              apiKey: key.trim(),
              enabled: true,
            },
          },
        });
        setKey("");
      }}
    >
      <Input
        dir="ltr"
        type="password"
        size="sm"
        className="min-w-0 flex-1"
        aria-label={gt`API key for ${{ name: api.label }}`}
        placeholder={gt`API key`}
        value={key}
        onChange={(event) => setKey(event.target.value)}
      />
      <Button type="submit" size="sm" disabled={key.trim() === ""}>
        {gt`Save the key`}
      </Button>
      {api.keyPage ? (
        <a
          className="text-primary text-xs underline"
          href={api.keyPage}
          target="_blank"
          rel="noreferrer"
        >
          {gt`Get a key`}
        </a>
      ) : null}
    </form>
  );
}

/** The model picker of a generator, with whether its API answers. */
function Models(props: {
  readonly environmentId: EnvironmentId;
  readonly id: ProviderInstanceId;
  readonly config: TextGeneratorConfig;
  readonly offered: (model: string) => boolean;
}) {
  const gt = useGT();
  const { summaryModel, summaryGenerator } = useStudioSettings();
  const result = useTextGeneratorModels(props.environmentId, props.id, props.config);
  if (AsyncResult.isFailure(result)) {
    return (
      <p role="alert" className="text-warning-foreground text-xs">
        {gt`Not connected: this model API did not answer.`}
      </p>
    );
  }
  if (!AsyncResult.isSuccess(result)) return <Hint>{gt`Loading…`}</Hint>;
  return (
    <>
      <p className="text-success-foreground text-xs">{gt`Connected ✓`}</p>
      <SelectField
        label={gt`Model`}
        value={summaryGenerator === props.id ? summaryModel : ""}
        options={[
          { value: "", label: gt`Choose a model` },
          ...result.value
            .filter((model) => props.offered(model.id))
            .map((model) => ({ value: model.id, label: model.name })),
        ]}
        onChange={(model) =>
          writeStudioSettings({ summaryGenerator: props.id, summaryModel: model })
        }
      />
    </>
  );
}

export function CompactionSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const environmentId = usePrimaryEnvironmentId();
  const textGenerators = usePrimarySettings((settings) => settings.textGenerators);
  const save = useUpdatePrimarySettings();
  const startOllama = useAtomCommand(serverEnvironment.studioStartOllama, { reportFailure: false });
  const memory = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.studioMemoryStatus({ environmentId, input: {} }),
    useMessages(),
  );
  const cloud = memory.data?.cloudSync ?? false;
  const cwd = useProjects().find(
    (project) => project.environmentId === environmentId,
  )?.workspaceRoot;
  const [ollamaError, setOllamaError] = useState<string | null>(null);

  const generators = (
    Object.entries(textGenerators) as Array<[ProviderInstanceId, TextGeneratorConfig]>
  ).filter(([, config]) => config.enabled) satisfies Generators;
  const find = (api: Api) => generators.find(([, config]) => config.baseUrl.includes(api.host));
  const source = studio.summarySource;
  const free = find(FREE_APIS[source]);
  const paid = generators.find(([id]) => id === studio.summaryGenerator);

  const choose = (compactionEngine: StudioSettings["compactionEngine"]) =>
    writeStudioSettings({ compactionEngine });
  const chooseFree = (summarySource: FreeSource) => {
    const found = find(FREE_APIS[summarySource]);
    writeStudioSettings({
      compactionEngine: "model",
      summarySource,
      summaryGenerator: found?.[0] ?? "",
      summaryModel: found?.[0] === studio.summaryGenerator ? studio.summaryModel : "",
    });
  };
  const connectOllama = async () => {
    chooseFree("ollama");
    setOllamaError(null);
    if (environmentId === null) return;
    const result = await startOllama({ environmentId, input: {} });
    if (result._tag === "Failure") {
      const cause = squashAtomCommandFailure(result);
      setOllamaError(cause instanceof Error ? cause.message : String(cause));
      return;
    }
    const api = FREE_APIS.ollama;
    if (!find(api)) {
      save({
        textGenerators: {
          [ProviderInstanceId.make(api.id)]: {
            kind: api.kind,
            label: api.label,
            baseUrl: api.baseUrl,
            apiKey: "",
            enabled: true,
          },
        },
      });
    }
  };

  const freeChoices: ReadonlyArray<{
    readonly id: FreeSource;
    readonly title: string;
    readonly detail: string;
  }> = [
    {
      id: "ollama",
      title: gt`Ollama (installed local model)`,
      detail: gt`A model on this machine writes the summary.`,
    },
    {
      id: "openrouter",
      title: gt`OpenRouter (:free models)`,
      detail: gt`A free OpenRouter model writes the summary. It needs an OpenRouter key.`,
    },
    {
      id: "gemini",
      title: gt`Google Gemini (free tier)`,
      detail: gt`A Gemini Flash model writes the summary. It needs a Google AI Studio key.`,
    },
  ];
  return (
    <>
      <Group title={gt`Built-in compaction`}>
        <div data-feature="compaction-native">
          <Choice
            title={gt`Basic built-in compaction (native T3 Code)`}
            detail={gt`The original compaction of T3 Code and of the discussion's provider (/compact). Nothing to set up; the summary uses your allowance.`}
            checked={studio.compactionEngine === "native"}
            ready
            status={gt`Built-in · Ready ✓`}
            onSelect={() => choose("native")}
          />
        </div>
      </Group>
      <Group title={gt`Free or local compaction`}>
        <Choice
          title={gt`Local algorithmic compaction`}
          detail={gt`Fully offline, no tokens. The next message starts a fresh session carrying your requests, the files changed, the errors and the recent turns.`}
          checked={studio.compactionEngine === "local"}
          ready
          onSelect={() => choose("local")}
        />
        {freeChoices.map((choice) => {
          const selected = studio.compactionEngine === "model" && source === choice.id;
          return (
            <Choice
              key={choice.id}
              title={choice.title}
              detail={choice.detail}
              checked={selected}
              ready={find(FREE_APIS[choice.id]) !== undefined}
              onSelect={() => chooseFree(choice.id)}
              onConnect={
                choice.id === "ollama" ? () => void connectOllama() : () => chooseFree(choice.id)
              }
            />
          );
        })}
        {studio.compactionEngine === "model" ? (
          <>
            {free && environmentId !== null ? (
              <Models
                environmentId={environmentId}
                id={free[0]}
                config={free[1]}
                offered={(model) => isFreeModel(source, model)}
              />
            ) : source === "ollama" ? (
              <Hint>{gt`Press “Connect now” to start Ollama and link it to Studio.`}</Hint>
            ) : (
              <KeyForm api={FREE_APIS[source]} />
            )}
            {ollamaError ? (
              <p role="alert" className="break-words text-destructive-foreground text-xs">
                {ollamaError}
              </p>
            ) : null}
            <Hint>{gt`If the model is not ready, the local compaction is used.`}</Hint>
          </>
        ) : null}
      </Group>
      <Group title={gt`Paid compaction`}>
        <Choice
          title={gt`Claude-Mem Cloud Sync (cmem.ai)`}
          detail={gt`Syncs your memory to a paid cmem.ai account. The conversation itself is compacted locally.`}
          checked={studio.compactionEngine === "cloud"}
          ready={cloud}
          onSelect={() => choose("cloud")}
          onConnect={
            cloud || environmentId === null || cwd === undefined
              ? undefined
              : () => useCloudSyncStore.setState({ target: { environmentId, cwd } })
          }
        />
        <Choice
          title={gt`Fast model through a paid API`}
          detail={gt`Claude Haiku, GPT-4o mini, o4-mini or Gemini Flash writes the summary, billed to your API key.`}
          checked={studio.compactionEngine === "paid"}
          ready={paid !== undefined}
          onSelect={() => choose("paid")}
        />
        {studio.compactionEngine === "paid" ? (
          <>
            {generators.length > 0 ? (
              <SelectField
                label={gt`Model API`}
                value={studio.summaryGenerator}
                options={[
                  { value: "", label: gt`Choose a model API` },
                  ...generators.map(([id, config]) => ({ value: id, label: config.label ?? id })),
                ]}
                onChange={(summaryGenerator) =>
                  writeStudioSettings({ summaryGenerator, summaryModel: "" })
                }
              />
            ) : null}
            {paid && environmentId !== null ? (
              <Models
                environmentId={environmentId}
                id={paid[0]}
                config={paid[1]}
                offered={isFastModel}
              />
            ) : null}
            {PAID_APIS.filter((api) => !find(api)).map((api) => (
              <KeyForm key={api.id} api={api} />
            ))}
          </>
        ) : null}
      </Group>
      <Group title={gt`When to compact`}>
        <NumberField
          label={gt`Context threshold (tokens)`}
          value={studio.threshold}
          min={STUDIO_RANGES.threshold[0]}
          max={STUDIO_RANGES.threshold[1]}
          step={10_000}
          onChange={(threshold) => writeStudioSettings({ threshold })}
        />
        <NumberField
          label={gt`Recent turns kept`}
          value={studio.keptTurns}
          min={STUDIO_RANGES.keptTurns[0]}
          max={STUDIO_RANGES.keptTurns[1]}
          onChange={(keptTurns) => writeStudioSettings({ keptTurns })}
        />
        <Hint>
          {gt`It applies where Token saver is on with Background compaction, for agents that can start a fresh session.`}
        </Hint>
      </Group>
    </>
  );
}
