import * as Schema from "effect/Schema";
import { STUDIO_VERSION as RELEASE } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { STUDIO_VERSION } from "../../branding";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useStudioVersions } from "../claudeSettings/ChangelogSection";
import { openStudioSettings } from "../claudeSettings/settingsHub";
import { StudioLockup } from "../StudioBrand";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { useOnboardingCompleted } from "./hub";

function ReleaseNotes() {
  const [installed] = useStudioVersions();
  return (
    <ul className="flex max-h-[40dvh] flex-col gap-2 overflow-y-auto">
      {installed?.features.map((feature) => (
        <li key={feature.id} className="rounded-lg border bg-card px-3 py-2">
          <p className="font-medium">{feature.title}</p>
          <p className="text-muted-foreground">{feature.what}</p>
        </li>
      ))}
    </ul>
  );
}

/** Shown once after the release changed. A first launch has none recorded: the welcome covers it. */
function UpdateInstalledModule() {
  const gt = useGT();
  const [last, setLast] = useLocalStorage("studioAmethyst.lastLaunchedVersion", "", Schema.String);
  const [welcomed] = useOnboardingCompleted();
  // Read at launch, so a first launch never opens the window. An install already welcomed with
  // nothing recorded is older than this record, so it was updated.
  const [previous] = useState(() => last || (welcomed ? "unrecorded" : ""));
  const open = previous !== "" && last !== RELEASE;
  const seen = () => setLast(RELEASE);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the first launched release in localStorage
  useEffect(() => {
    if (previous === "") setLast(RELEASE);
  }, [previous, setLast]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && seen()}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{gt`Studio Amethyst has been updated!`}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {open ? (
            <div className="flex flex-col gap-3 text-sm">
              <StudioLockup />
              <p className="self-center rounded-full bg-primary/25 px-3 py-1 font-medium">
                {STUDIO_VERSION} ({RELEASE})
              </p>
              <ReleaseNotes />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-tip={gt`Open the full Guide`}
                  onClick={() => {
                    seen();
                    openStudioSettings();
                  }}
                >
                  {gt`Open the full Guide`}
                </Button>
                <Button type="button" size="sm" data-tip={gt`Great, continue`} onClick={seen}>
                  {gt`Great, continue`}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const UpdateInstalled = studioModule("UpdateInstalled", UpdateInstalledModule, {
  floating: true,
});
