import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useParams } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { CheckIcon, ChevronDownIcon, PencilIcon, PlugIcon } from "lucide-react";
import { createContext, use, useState } from "react";
import { createPortal } from "react-dom";

import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../../providerInstances";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useAccountName } from "../claudeAccounts/names";
import { RenameAccountForm } from "../claudeAccounts/RenameAccount";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { ComposerControl, type ComposerControlSize } from "../chat/ComposerControl";
import { composerFloatingLayerProps } from "../chat/composerEventScope";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ConnectAccountButton } from "../claudeAccounts/AccountHub";
import { openAccountHub } from "../claudeAccounts/hubStore";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";

/** The spot beside the header title where the account badge is drawn. */
export const AccountSlotContext = createContext<HTMLElement | null>(null);

interface ProviderSwitchProps {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly activeInstanceId: ProviderInstanceId;
  readonly activeModel: string;
  readonly modelsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<{ slug: string }>>;
  readonly lockedProvider: ProviderDriverKind | null;
  readonly lockedContinuationGroupKey: string | null;
  readonly getModelDisabledReason:
    | ((instanceId: ProviderInstanceId, model: string) => string | null | undefined)
    | undefined;
  readonly onSelect: (instanceId: ProviderInstanceId, model: string) => void;
}

/** The model a switch lands on: the current one when the account offers it, else its default. */
function modelFor(props: ProviderSwitchProps, entry: ProviderInstanceEntry) {
  const models = props.modelsByInstance.get(entry.instanceId) ?? [];
  return (
    models.find((model) => model.slug === props.activeModel)?.slug ??
    entry.models.find((model) => model.isDefault && !model.isCustom)?.slug ??
    models[0]?.slug
  );
}

function canSwitchTo(props: ProviderSwitchProps, entry: ProviderInstanceEntry) {
  if (!isProviderInstancePickerReady(entry)) return false;
  if (props.lockedProvider !== null && entry.driverKind !== props.lockedProvider) return false;
  if (
    props.lockedContinuationGroupKey !== null &&
    entry.continuationGroupKey !== props.lockedContinuationGroupKey
  ) {
    return false;
  }
  const model = modelFor(props, entry);
  return model !== undefined && !props.getModelDisabledReason?.(entry.instanceId, model);
}

const providerName = (driver: ProviderDriverKind) => PROVIDER_DISPLAY_NAMES[driver] ?? driver;

function ProviderIcon(props: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
}) {
  const accountName = useAccountName();
  const { entry } = props;
  return (
    <ProviderInstanceIcon
      driverKind={entry.driverKind}
      displayName={entry.displayName}
      accentColor={entry.accentColor}
      acpRegistryAgentId={entry.acpRegistryAgentId}
      acpRegistryIconUrl={entry.acpRegistryIconUrl}
      accountName={accountName(entry, props.entries)}
      className="size-4"
    />
  );
}

function Entries(
  props: ProviderSwitchProps & {
    readonly listed: ReadonlyArray<ProviderInstanceEntry>;
    readonly isActive: (entry: ProviderInstanceEntry) => boolean;
    readonly label: (entry: ProviderInstanceEntry) => string;
    /** Ends the list with the way to another account. */
    readonly connect?: boolean;
    readonly onRename?: () => void;
  },
) {
  const gt = useGT();
  return (
    <MenuPopup align="end" {...composerFloatingLayerProps}>
      {props.listed.map((entry) => (
        <MenuItem
          key={entry.instanceId}
          disabled={!canSwitchTo(props, entry)}
          onClick={() => {
            const model = modelFor(props, entry);
            if (model !== undefined) props.onSelect(entry.instanceId, model);
          }}
        >
          <ProviderIcon entry={entry} entries={props.entries} />
          <span className="min-w-0 truncate">{props.label(entry)}</span>
          {props.isActive(entry) ? <CheckIcon className="ms-auto size-4" /> : null}
        </MenuItem>
      ))}
      {props.connect ? (
        <>
          <MenuSeparator />
          {props.onRename ? (
            <MenuItem onClick={props.onRename}>
              <PencilIcon />
              {gt`Rename this account`}
            </MenuItem>
          ) : null}
          <MenuItem onClick={() => openAccountHub()}>
            <PlugIcon />
            {gt`Connect an AI account`}
          </MenuItem>
        </>
      ) : null}
    </MenuPopup>
  );
}

/** Picks the AI provider: one row per kind of agent, landing on its first usable account. */
function ConnectorButtonModule(
  props: ProviderSwitchProps & { readonly size: ComposerControlSize },
) {
  const gt = useGT();
  const active = props.entries.find((entry) => entry.instanceId === props.activeInstanceId);
  const drivers = new Map<ProviderDriverKind, ProviderInstanceEntry>();
  for (const entry of props.entries) {
    if (!entry.enabled) continue;
    const current = drivers.get(entry.driverKind);
    if (
      !current ||
      entry.instanceId === props.activeInstanceId ||
      (!canSwitchTo(props, current) && canSwitchTo(props, entry))
    ) {
      drivers.set(entry.driverKind, entry);
    }
  }
  return (
    <Menu>
      <MenuTrigger
        render={
          <ComposerControl
            size={props.size}
            data-feature="connector"
            aria-label={
              active
                ? gt`Connector: ${{ name: providerName(active.driverKind) }}`
                : gt`Choose a connector`
            }
          />
        }
      >
        {active ? <ProviderIcon entry={active} entries={props.entries} /> : <PlugIcon />}
      </MenuTrigger>
      <Entries
        {...props}
        listed={[...drivers.values()]}
        isActive={(entry) => entry.driverKind === active?.driverKind}
        label={(entry) => providerName(entry.driverKind)}
      />
    </Menu>
  );
}

/** Beside the thread title: the account in use, and the others of the same kind one click away. */
function AccountBadgeModule(props: ProviderSwitchProps) {
  const gt = useGT();
  const slot = use(AccountSlotContext);
  const accountName = useAccountName();
  const routed = useParams({
    strict: false,
    select: (params) => ("environmentId" in params ? (params.environmentId ?? null) : null),
  }) as EnvironmentId | null;
  const primary = usePrimaryEnvironmentId();
  const environmentId = routed ?? primary;
  const [renaming, setRenaming] = useState(false);
  const active = props.entries.find((entry) => entry.instanceId === props.activeInstanceId);
  if (!slot) return null;
  if (!active) return createPortal(<ConnectAccountButton />, slot);
  return createPortal(
    <>
      <Menu>
        <MenuTrigger
          render={
            <ComposerControl
              size="xs"
              data-account-badge=""
              aria-label={gt`Account: ${{ name: accountName(active, props.entries) }}`}
            />
          }
        >
          <ProviderIcon entry={active} entries={props.entries} />
          <span className="max-w-32 truncate">{accountName(active, props.entries)}</span>
          <ChevronDownIcon />
        </MenuTrigger>
        <Entries
          {...props}
          listed={props.entries.filter(
            (entry) => entry.enabled && entry.driverKind === active.driverKind,
          )}
          isActive={(entry) => entry.instanceId === props.activeInstanceId}
          label={(entry) => accountName(entry, props.entries)}
          connect
          onRename={() => setRenaming(true)}
        />
      </Menu>
      <ConnectAccountButton />
      {environmentId === null ? null : (
        <Dialog open={renaming} onOpenChange={setRenaming}>
          <DialogPopup className="max-w-sm">
            <DialogHeader>
              <DialogTitle>{gt`Rename this account`}</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              {renaming ? (
                <RenameAccountForm
                  environmentId={environmentId}
                  entry={active}
                  entries={props.entries}
                  onDone={() => setRenaming(false)}
                />
              ) : null}
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
      {active.snapshot.auth.status === "unauthenticated" ? (
        <Button type="button" size="xs" onClick={() => openAccountHub(active.instanceId, true)}>
          {gt`Reconnect now`}
        </Button>
      ) : null}
    </>,
    slot,
  );
}

export const AccountBadge = studioModule("AccountBadge", AccountBadgeModule);
export const ConnectorButton = studioModule("ConnectorButton", ConnectorButtonModule);
