import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { useQuietThreadShells } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAutoStore } from "../claudeAuto/store";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { countdownSeconds, isWorkPending, usePowerSwitch } from "./power";

/** A reply that ends may be followed at once by a retry or the next step. */
const SETTLE_MS = 3_000;

/** Mounted while the switch is on: waits for the work to end, counts down, then acts. */
function ArmedPower({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const shells = useQuietThreadShells();
  const { store } = useAutoStore();
  const { powerAction, powerDelaySeconds } = useStudioSettings();
  const arm = usePowerSwitch((state) => state.arm);
  const power = useAtomCommand(serverEnvironment.studioPower, { reportFailure: false });
  const busy = isWorkPending(
    shells
      .filter((shell) => shell.environmentId === environmentId && !shell.archivedAt)
      .map((shell) => ({
        shell,
        queue: store.queues[scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id))],
      })),
  );
  // Turning the switch on while nothing runs waits for the next task instead of acting at once.
  const worked = useRef(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- starts the countdown once the server's work has stayed ended
  useEffect(() => {
    if (busy) {
      worked.current = true;
      return;
    }
    if (!worked.current) return;
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      setDeadline(Date.now() + countdownSeconds(powerDelaySeconds) * 1000);
    }, SETTLE_MS);
    // Work that resumes, or a new delay, drops the countdown.
    return () => {
      window.clearTimeout(timer);
      setDeadline(null);
    };
  }, [busy, powerDelaySeconds]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs the countdown clock and fires the action at its end
  useEffect(() => {
    if (deadline === null) return;
    const clock = window.setInterval(() => setNow(Date.now()), 250);
    const fire = window.setTimeout(() => {
      // Off first: the computer must not stop again on its next start.
      arm(null);
      void power({ environmentId, input: { action: powerAction } }).then((result) => {
        if (result._tag === "Failure") {
          toastManager.add({ type: "error", title: gt`Could not stop the computer.` });
        }
      });
    }, deadline - Date.now());
    return () => {
      window.clearInterval(clock);
      window.clearTimeout(fire);
    };
  }, [deadline, powerAction, environmentId, arm, power, gt]);

  if (deadline === null) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const left = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-12 z-[200] mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-xl border-2 border-destructive bg-popover px-4 py-3 text-popover-foreground shadow-2xl [-webkit-app-region:no-drag]"
    >
      <p className="font-medium text-sm tabular-nums">
        {powerAction === "sleep"
          ? gt`The PC goes to sleep in ${{ left }}`
          : gt`The PC shuts down in ${{ left }}`}
      </p>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        data-tip={gt`Stop the countdown`}
        onClick={() => arm(null)}
      >
        {gt`Cancel the shutdown`}
      </Button>
    </div>
  );
}

function PowerWatcherModule() {
  const armed = usePowerSwitch((state) => state.armed);
  return armed ? <ArmedPower key={armed} environmentId={armed} /> : null;
}

export const PowerWatcher = studioModule("PowerWatcher", PowerWatcherModule, { floating: true });
