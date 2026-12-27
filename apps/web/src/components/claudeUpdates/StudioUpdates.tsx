import { useGT } from "gt-react";
import { useEffect, useEffectEvent } from "react";

import { usePrimaryEnvironmentId } from "../../state/environments";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { useCheckUpdates, useUpdateActions } from "./actions";
import { pendingUpdates, skipUpdates, useUpdates, worthAsking } from "./store";
import { UpdatesPanel } from "./UpdatesPanel";

const EVERY_MS = 6 * 60 * 60 * 1000;

/** Looks for updates at launch and every few hours, and offers what it finds. */
function StudioUpdatesModule() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const check = useCheckUpdates();
  const { install } = useUpdateActions();
  const { status, busy, later, panelOpen } = useUpdates();
  const pending = pendingUpdates(status);
  const asking = !later && !panelOpen && !busy && worthAsking(pending);
  const look = useEffectEvent(() => void check());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server, which asks GitHub, at launch and on a timer
  useEffect(() => {
    if (environmentId === null) return;
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [environmentId]);

  return (
    <>
      <Dialog open={asking} onOpenChange={(open) => !open && useUpdates.setState({ later: true })}>
        <DialogPopup className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{gt`Updates are ready`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <ul className="flex flex-col gap-2">
              {pending.map((update) => (
                <li
                  key={update.target}
                  className="rounded-lg border border-primary/60 bg-primary/15 p-3"
                >
                  <p className="font-medium">
                    {update.target === "studio"
                      ? gt`Studio Amethyst update available`
                      : gt`T3 Code update available`}
                  </p>
                  <p className="text-muted-foreground text-sm">{update.version}</p>
                </li>
              ))}
            </ul>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              data-tip={gt`Skip this version`}
              onClick={() => skipUpdates(pending)}
            >
              {gt`Do not update`}
            </Button>
            <Button
              type="button"
              variant="outline"
              data-tip={gt`Ask at next launch`}
              onClick={() => useUpdates.setState({ later: true })}
            >
              {gt`Remind me next time`}
            </Button>
            {status?.canInstall ? (
              <Button
                type="button"
                data-tip={gt`Back up, then update`}
                onClick={() => void install(pending.map((update) => update.target))}
              >
                {gt`Update now`}
              </Button>
            ) : (
              <Button
                type="button"
                data-tip={gt`Open the updates panel`}
                onClick={() => useUpdates.setState({ panelOpen: true, later: true })}
              >
                {gt`See the updates`}
              </Button>
            )}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      <Dialog open={panelOpen} onOpenChange={(open) => useUpdates.setState({ panelOpen: open })}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{gt`Updates`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>{panelOpen ? <UpdatesPanel /> : null}</DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export const StudioUpdates = studioModule("StudioUpdates", StudioUpdatesModule, {
  floating: true,
});
