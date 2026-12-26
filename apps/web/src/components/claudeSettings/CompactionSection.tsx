import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { TextGeneratorConfig } from "@t3tools/contracts/settings";
import { Link } from "@tanstack/react-router";
import { useGT } from "gt-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { usePrimarySettings } from "../../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useTextGeneratorModels } from "../../textGenerators";
import { Group, Hint, NumberField, SelectField } from "./fields";
import {
  STUDIO_RANGES,
  type StudioSettings,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

/** OpenRouter bills every model whose id does not end in `:free`. */
const isPaidModel = (config: TextGeneratorConfig, model: string) =>
  config.baseUrl.includes("openrouter.ai") && !model.endsWith(":free");

function ModelField(props: {
  readonly environmentId: EnvironmentId;
  readonly id: ProviderInstanceId;
  readonly config: TextGeneratorConfig;
  readonly value: string;
}) {
  const gt = useGT();
  const result = useTextGeneratorModels(props.environmentId, props.id, props.config);
  if (AsyncResult.isFailure(result)) {
    return <Hint>{gt`This model API did not answer. Check it in the settings.`}</Hint>;
  }
  const models = AsyncResult.isSuccess(result)
    ? result.value.filter((model) => !isPaidModel(props.config, model.id))
    : [];
  return (
    <SelectField
      label={gt`Model`}
      value={props.value}
      options={[
        { value: "", label: AsyncResult.isSuccess(result) ? gt`Choose a model` : gt`Loading…` },
        ...models.map((model) => ({ value: model.id, label: model.name })),
      ]}
      onChange={(summaryModel) => writeStudioSettings({ summaryModel })}
    />
  );
}

export function CompactionSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const environmentId = usePrimaryEnvironmentId();
  const textGenerators = usePrimarySettings((settings) => settings.textGenerators);
  const generators = (
    Object.entries(textGenerators) as Array<[ProviderInstanceId, TextGeneratorConfig]>
  ).filter(([, config]) => config.enabled);
  const chosen = generators.find(([id]) => id === studio.summaryGenerator);
  const engines: ReadonlyArray<{
    readonly id: StudioSettings["compactionEngine"];
    readonly title: string;
    readonly detail: string;
  }> = [
    {
      id: "local",
      title: gt`Local algorithmic compaction (100% free)`,
      detail: gt`No AI call. The next message starts a fresh session carrying your earlier requests, the files changed, the errors and the recent turns in full.`,
    },
    {
      id: "model",
      title: gt`Free or local model`,
      detail: gt`Ollama, an OpenRouter :free model or Gemini's free tier writes the summary. If it is not ready, the local compaction is used.`,
    },
    {
      id: "native",
      title: gt`Provider's own compaction (/compact)`,
      detail: gt`The provider summarises with its own model, which uses tokens.`,
    },
  ];
  return (
    <>
      <Group title={gt`Compaction engine`}>
        {engines.map((engine) => (
          <label key={engine.id} className="flex items-start gap-2">
            <input
              type="radio"
              name="studio-compaction-engine"
              className="mt-1 accent-primary"
              checked={studio.compactionEngine === engine.id}
              onChange={() => writeStudioSettings({ compactionEngine: engine.id })}
            />
            <span className="min-w-0">
              <span className="block font-medium">{engine.title}</span>
              <Hint>{engine.detail}</Hint>
            </span>
          </label>
        ))}
      </Group>
      {studio.compactionEngine === "model" ? (
        <Group title={gt`Summary model`}>
          {generators.length === 0 ? (
            <Hint>{gt`Add Ollama, OpenRouter or Gemini as a text generator first.`}</Hint>
          ) : (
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
          )}
          {chosen && environmentId !== null ? (
            <ModelField
              environmentId={environmentId}
              id={chosen[0]}
              config={chosen[1]}
              value={studio.summaryModel}
            />
          ) : null}
          <Link to="/settings" className="text-primary text-xs underline">
            {gt`Open the settings to add a model API`}
          </Link>
        </Group>
      ) : null}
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
