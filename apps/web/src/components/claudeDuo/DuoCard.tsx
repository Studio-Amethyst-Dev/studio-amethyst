import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { MessagesSquareIcon } from "lucide-react";

import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { PowerSwitch } from "../claudePower/PowerSwitch";
import { Button } from "../ui/button";
import { DuoStatus } from "./DuoStatus";
import { SeatEditor } from "./SeatEditor";
import { useDuoStore } from "./store";

/** In the thread details: turns Duo on for this discussion and chooses its AIs. */
function DuoCardModule(props: {
  readonly environmentId: EnvironmentId | null;
  readonly threadId: ThreadId | null;
}) {
  const gt = useGT();
  const [duo, setDuo] = useDuoStore();
  if (props.environmentId === null || props.threadId === null) return null;
  const key = scopedThreadKey(scopeThreadRef(props.environmentId, props.threadId));
  const open = duo.open[key] === true;
  return (
    <div className="flex flex-wrap items-center gap-2 p-2">
      <Button
        type="button"
        size="xs"
        variant={open ? "secondary" : "ghost"}
        data-tip={gt`Multi-AI Duo mode`}
        data-feature="duo"
        aria-pressed={open}
        onClick={() =>
          setDuo((current) => ({ ...current, open: { ...current.open, [key]: !open } }))
        }
      >
        <MessagesSquareIcon />
        {gt`Duo`}
      </Button>
      <DuoStatus threadKey={key} />
      <PowerSwitch environmentId={props.environmentId} />
      {open ? (
        <div className="w-full">
          <SeatEditor />
        </div>
      ) : null}
    </div>
  );
}

export const DuoCard = studioModule("DuoCard", DuoCardModule);
