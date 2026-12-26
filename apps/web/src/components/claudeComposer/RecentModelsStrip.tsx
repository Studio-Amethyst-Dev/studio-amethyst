import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useGT } from "gt-react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { Button } from "../ui/button";

function RecentModelsStripModule(props: {
  readonly recents: ReadonlyArray<{ readonly instanceId: string; readonly model: string }>;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance:
    | ReadonlyMap<ProviderInstanceId, ReadonlyArray<{ slug: string; name: string }>>
    | undefined;
  readonly lockedProvider: ProviderDriverKind | null;
  readonly onSelect: (instanceId: ProviderInstanceId, model: string) => void;
}) {
  const gt = useGT();
  // A model that was removed, or that this thread cannot switch to, is left out.
  const available = props.recents.flatMap((recent) => {
    const entry = props.instanceEntries.find((item) => item.instanceId === recent.instanceId);
    if (!entry || !entry.enabled) return [];
    if (props.lockedProvider !== null && entry.driverKind !== props.lockedProvider) return [];
    const option = props.modelOptionsByInstance
      ?.get(entry.instanceId)
      ?.find((item) => item.slug === recent.model);
    return option ? [{ instanceId: entry.instanceId, slug: option.slug, name: option.name }] : [];
  });
  if (available.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-border/70 px-2 py-1.5">
      <span className="text-muted-foreground text-xs">{gt`Recent`}</span>
      {available.map((model) => (
        <Button
          key={`${model.instanceId}:${model.slug}`}
          type="button"
          size="xs"
          variant="ghost"
          onClick={() => props.onSelect(model.instanceId, model.slug)}
        >
          {model.name}
        </Button>
      ))}
    </div>
  );
}

export const RecentModelsStrip = studioModule("RecentModelsStrip", RecentModelsStripModule);
