import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { ChevronDownIcon, MoonIcon, PowerIcon } from "lucide-react";
import { useState } from "react";

import { serverEnvironment } from "../../state/server";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { usePowerSwitch } from "./power";
import { PowerSettings } from "./PowerSettings";

/** The quick switch beside Duo, with its options folded under it. */
export function PowerSwitch({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const armed = usePowerSwitch((state) => state.armed === environmentId);
  const arm = usePowerSwitch((state) => state.arm);
  const permitted = useAtomValue(serverEnvironment.studioPower.permissionAtom(environmentId));
  const { powerAction } = useStudioSettings();
  const [expanded, setExpanded] = useState(false);
  const tip = gt`Auto shutdown or sleep`;
  return (
    <>
      <div
        data-feature="power-switch"
        data-tip={tip}
        className="ms-auto flex items-center gap-1.5 text-xs"
      >
        {powerAction === "sleep" ? (
          <MoonIcon className="size-3.5" />
        ) : (
          <PowerIcon className="size-3.5" />
        )}
        <Switch
          size="sm"
          checked={armed}
          disabled={!permitted}
          aria-label={tip}
          onCheckedChange={(on) => arm(on ? environmentId : null)}
        />
        <span className="w-7 tabular-nums">{armed ? gt`ON` : gt`OFF`}</span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          data-tip={gt`Power options`}
          aria-expanded={expanded}
          aria-label={gt`Shutdown and sleep options`}
          onClick={() => setExpanded((open) => !open)}
        >
          <ChevronDownIcon />
        </Button>
      </div>
      {expanded ? (
        <div className="flex w-full flex-col gap-2 rounded-lg border bg-card p-2 text-xs">
          <PowerSettings />
        </div>
      ) : null}
    </>
  );
}
