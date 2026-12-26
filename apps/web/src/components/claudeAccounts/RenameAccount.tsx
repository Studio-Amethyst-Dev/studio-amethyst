import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { PencilIcon } from "lucide-react";
import { useState } from "react";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { useEnvironmentScope } from "../../state/session";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { customAccountName, useAccountName } from "./names";

interface Props {
  readonly environmentId: EnvironmentId;
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
}

/** A field that saves the account's name; an empty one brings back its number. */
export function RenameAccountForm({
  environmentId,
  entry,
  entries,
  onDone,
}: Props & { readonly onDone: () => void }) {
  const gt = useGT();
  const accountName = useAccountName();
  const instances = useEnvironmentSettings(environmentId).providerInstances;
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const [name, setName] = useState(customAccountName(entry) ?? "");
  const save = () => {
    const { displayName: _, ...current } = instances[entry.instanceId] ?? {
      driver: entry.driverKind,
    };
    const next = name.trim();
    void persist(
      {
        operation: "upsert",
        instanceId: entry.instanceId,
        instance: next ? { ...current, displayName: next } : current,
      },
      {},
    );
    onDone();
  };
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Input
        autoFocus
        size="sm"
        aria-label={gt`Account name`}
        placeholder={accountName(entry, entries)}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          onDone();
        }}
      />
      <Button type="submit" size="xs">
        {gt`Save`}
      </Button>
    </form>
  );
}

/** The account's name, renamed by its pencil or a double click. */
export function AccountName(props: Props) {
  const gt = useGT();
  const accountName = useAccountName();
  const canManage = useEnvironmentScope(props.environmentId, AuthProvidersManageScope);
  const [editing, setEditing] = useState(false);
  const name = accountName(props.entry, props.entries);
  if (editing) return <RenameAccountForm {...props} onDone={() => setEditing(false)} />;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <span className="truncate" onDoubleClick={() => canManage && setEditing(true)}>
        {name}
      </span>
      {canManage ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          data-tip={gt`Rename`}
          aria-label={gt`Rename ${{ name }}`}
          onClick={() => setEditing(true)}
        >
          <PencilIcon />
        </Button>
      ) : null}
    </span>
  );
}
