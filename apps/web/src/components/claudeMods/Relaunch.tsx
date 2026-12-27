import { useGT } from "gt-react";
import { RotateCwIcon } from "lucide-react";
import { useState } from "react";

import { readLocalApi } from "../../localApi";
import { useQuietThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { collectClientData } from "./backup";
import { needsRelaunch, useMods } from "./mods";

/** Saves what is in flight, then starts the app again: the page alone in a browser. */
export function RelaunchButton() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const threads = useQuietThreadShells();
  const save = useAtomCommand(serverEnvironment.studioSaveClientData, { reportFailure: false });
  const [busy, setBusy] = useState(false);

  const relaunch = async () => {
    const answering = threads.some((thread) => thread.runtime?.status === "running");
    const desktop = window.desktopBridge?.relaunchStudio;
    if (
      desktop &&
      answering &&
      !(await readLocalApi()?.dialogs.confirm(
        gt`A reply is still being written and will be stopped. Relaunch anyway?`,
      ))
    ) {
      return;
    }
    setBusy(true);
    if (desktop && environmentId !== null) {
      await save({ environmentId, input: { values: collectClientData(window.localStorage) } });
    }
    // Drafts and other debounced state are written on these events.
    window.dispatchEvent(new Event("pagehide"));
    if (desktop) await desktop();
    else window.location.reload();
  };

  return (
    <Button
      type="button"
      size="sm"
      data-tip={gt`Restart and apply`}
      data-feature="relaunch"
      disabled={busy}
      onClick={() => void relaunch()}
    >
      <RotateCwIcon />
      {gt`Relaunch Studio Amethyst`}
    </Button>
  );
}

/** Shown from the moment the mods on disk differ from the ones this session runs. */
export function RelaunchBanner({ className }: { readonly className?: string }) {
  const gt = useGT();
  const mods = useMods();
  if (!needsRelaunch(mods)) return null;
  return (
    <div
      role="status"
      className={`flex flex-col gap-2 rounded-lg border border-primary/60 bg-primary/15 p-2 text-xs ${className ?? ""}`}
    >
      <span>{gt`Your mods changed. Relaunch to apply them.`}</span>
      <RelaunchButton />
    </div>
  );
}
