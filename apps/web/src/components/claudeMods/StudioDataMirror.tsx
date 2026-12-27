import { useEffect, useEffectEvent } from "react";

import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { collectClientData } from "./backup";

/**
 * Keeps a copy of this app's Studio settings and mods in its data folder, so that importing that
 * folder into another install brings them along.
 */
function StudioDataMirrorModule() {
  const environmentId = usePrimaryEnvironmentId();
  const save = useAtomCommand(serverEnvironment.studioSaveClientData, { reportFailure: false });
  const mirror = useEffectEvent((target: typeof environmentId) => {
    // Only the app's own server: a remote one holds another machine's copy.
    if (target === null || !window.desktopBridge) return;
    void save({ environmentId: target, input: { values: collectClientData(window.localStorage) } });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- copies localStorage to the data folder at launch and when the window hides
  useEffect(() => {
    mirror(environmentId);
    const hidden = () => {
      if (document.visibilityState === "hidden") mirror(environmentId);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [environmentId]);
  return null;
}

export const StudioDataMirror = studioModule("StudioDataMirror", StudioDataMirrorModule, {
  floating: true,
});
