import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { AccountModelPicker } from "../claudeStartup/AccountModelPicker";
import { Group, Hint, SelectField } from "./fields";
import { useStudioSettings, writeStudioSettings } from "./studioSettings";

export function StartupSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const entries = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  return (
    <>
      <Group title={gt`At launch`}>
        <SelectField
          label={gt`Interface at launch`}
          value={studio.startupInterface}
          options={[
            { value: "last", label: gt`Last used` },
            { value: "studio", label: gt`Studio Amethyst` },
            { value: "t3", label: gt`Standard T3 Code` },
          ]}
          onChange={(startupInterface) => writeStudioSettings({ startupInterface })}
        />
        <SelectField
          label={gt`Opening screen`}
          value={studio.startupScreen}
          options={[
            { value: "auto", label: gt`Current behaviour (last project)` },
            { value: "last", label: gt`Last discussion` },
            { value: "new", label: gt`Home / Create page (New)` },
          ]}
          onChange={(startupScreen) => writeStudioSettings({ startupScreen })}
        />
        <Hint>
          {gt`By default the desktop app already opens a new discussion in your last project.`}
        </Hint>
      </Group>
      <Group title={gt`Connector and model at launch`}>
        <SelectField
          label={gt`Selection`}
          value={studio.startupModel}
          options={[
            { value: "last", label: gt`Last used, automatically` },
            { value: "ask", label: gt`Ask at every launch` },
            { value: "fixed", label: gt`My default connector and model` },
          ]}
          onChange={(startupModel) => writeStudioSettings({ startupModel })}
        />
        {studio.startupModel === "fixed" ? (
          <AccountModelPicker
            entries={entries}
            value={{ instanceId: studio.fixedInstanceId, model: studio.fixedModel }}
            onChange={(value) =>
              writeStudioSettings({ fixedInstanceId: value.instanceId, fixedModel: value.model })
            }
          />
        ) : null}
      </Group>
    </>
  );
}
