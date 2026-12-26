import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { useGT } from "gt-react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { useAccountName } from "../claudeAccounts/names";
import { SelectField } from "../claudeSettings/fields";

export interface PickedModel {
  readonly instanceId: string;
  readonly model: string;
}

const firstModel = (entry: ProviderInstanceEntry | undefined) =>
  (entry?.models.find((model) => model.isDefault) ?? entry?.models[0])?.slug ?? "";

/** Connector, then one of its accounts, then one of that account's models. */
export function AccountModelPicker(props: {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly value: PickedModel;
  readonly onChange: (value: PickedModel) => void;
}) {
  const gt = useGT();
  const accountName = useAccountName();
  const enabled = props.entries.filter((entry) => entry.enabled);
  const chosen = enabled.find((entry) => entry.instanceId === props.value.instanceId);
  const drivers = [...new Set(enabled.map((entry) => entry.driverKind))];
  const accounts = enabled.filter((entry) => entry.driverKind === chosen?.driverKind);
  const pick = (entry: ProviderInstanceEntry | undefined) =>
    props.onChange({ instanceId: entry?.instanceId ?? "", model: firstModel(entry) });
  const name = (driver: ProviderDriverKind) => PROVIDER_DISPLAY_NAMES[driver] ?? driver;
  return (
    <>
      <SelectField
        label={gt`Connector`}
        value={chosen?.driverKind ?? ""}
        options={[
          { value: "", label: gt`Choose a connector` },
          ...drivers.map((driver) => ({ value: driver as string, label: name(driver) })),
        ]}
        onChange={(driver) => pick(enabled.find((entry) => entry.driverKind === driver))}
      />
      {chosen ? (
        <>
          <SelectField
            label={gt`Account`}
            value={props.value.instanceId}
            options={accounts.map((entry) => ({
              value: entry.instanceId as string,
              label: accountName(entry, props.entries),
            }))}
            onChange={(id) => pick(accounts.find((entry) => entry.instanceId === id))}
          />
          <SelectField
            label={gt`Model`}
            value={props.value.model}
            options={chosen.models.map((model) => ({ value: model.slug, label: model.name }))}
            onChange={(model) => props.onChange({ ...props.value, model })}
          />
        </>
      ) : null}
    </>
  );
}
