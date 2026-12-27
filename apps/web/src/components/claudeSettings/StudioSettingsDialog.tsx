import { STUDIO_VERSION } from "../../branding";
import { BillingSection } from "./BillingSection";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useGT } from "gt-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { LogPanel } from "../claudeLogs/LogCenter";
import { PowerSettings } from "../claudePower/PowerSettings";
import { openWelcome } from "../claudeOnboarding/hub";
import { AmethystSettingsIcon } from "./AmethystSettingsIcon";
import { closeStudioSettings, openStudioSettings, useStudioSettingsWindow } from "./settingsHub";
import { AmethystLogo, StudioWordmark } from "../StudioBrand";
import { AppearanceSection } from "./AppearanceSection";
import { ChangelogSection } from "./ChangelogSection";
import { CompactionSection } from "./CompactionSection";
import { DataSection } from "./DataSection";
import { Group } from "./fields";
import { NotificationSection } from "./NotificationSection";
import { LayoutSection, WatchdogSection } from "./PreferenceSections";
import { StartupSection } from "./StartupSection";
import { TrashSection } from "./TrashSection";
import { UpdatesPanel } from "../claudeUpdates/UpdatesPanel";

export type SectionId =
  | "changelog"
  | "updates"
  | "startup"
  | "appearance"
  | "data"
  | "mods"
  | "billing"
  | "compaction"
  | "notifications"
  | "layout"
  | "watchdog"
  | "power"
  | "trash"
  | "logs";

function StudioSettingsWindow({ close }: { readonly close: () => void }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [section, setSection] = useState<SectionId>("changelog");
  const sections: ReadonlyArray<{ readonly id: SectionId; readonly label: string }> = [
    { id: "changelog", label: `${gt`What's new & guide`} · ${STUDIO_VERSION}` },
    { id: "updates", label: gt`Updates` },
    { id: "startup", label: gt`Startup & behaviour` },
    { id: "appearance", label: gt`Appearance & Studio theme` },
    { id: "data", label: gt`Data & migration` },
    { id: "mods", label: gt`Mods & backup` },
    { id: "billing", label: gt`Plans, costs & calibration` },
    { id: "compaction", label: gt`Compaction` },
    { id: "notifications", label: gt`Notifications` },
    { id: "layout", label: gt`Sidebar & input` },
    { id: "watchdog", label: gt`Watchdog & backup` },
    { id: "power", label: gt`Shutdown & sleep` },
    { id: "trash", label: gt`Trash & deletion` },
    { id: "logs", label: gt`Logs` },
  ];
  return (
    <div className="flex h-[min(34rem,70dvh)] gap-3 max-sm:flex-col">
      <nav
        aria-label={gt`Studio Amethyst settings`}
        className="flex w-52 shrink-0 flex-col gap-1 max-sm:w-full max-sm:flex-row max-sm:flex-wrap"
      >
        {sections.map((entry) => (
          <Button
            key={entry.id}
            type="button"
            size="sm"
            variant={section === entry.id ? "secondary" : "ghost"}
            data-tip={entry.label}
            aria-current={section === entry.id ? "page" : undefined}
            onClick={() => setSection(entry.id)}
          >
            {entry.label}
          </Button>
        ))}
      </nav>
      <div
        data-feature="settings-section"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto pe-1 text-sm"
      >
        {section === "changelog" ? (
          <ChangelogSection close={close} showSection={setSection} />
        ) : null}
        {section === "updates" ? <UpdatesPanel /> : null}
        {section === "startup" ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-start"
              data-tip={gt`Show the welcome again`}
              onClick={() => {
                close();
                openWelcome();
              }}
            >
              {gt`Show the welcome again`}
            </Button>
            <StartupSection />
          </>
        ) : null}
        {section === "appearance" ? <AppearanceSection /> : null}
        {section === "data" ? <DataSection /> : null}
        {section === "mods" ? (
          <>
            <Button
              type="button"
              size="sm"
              className="self-start"
              data-tip={gt`Mod Workshop`}
              data-feature="mod-workshop"
              onClick={() => {
                close();
                void navigate({ to: "/mods", search: {} });
              }}
            >
              {gt`Open the Mod Workshop`}
            </Button>
            <DataSection />
          </>
        ) : null}
        {section === "billing" ? <BillingSection /> : null}
        {section === "compaction" ? <CompactionSection /> : null}
        {section === "notifications" ? <NotificationSection /> : null}
        {section === "layout" ? <LayoutSection /> : null}
        {section === "watchdog" ? <WatchdogSection /> : null}
        {section === "power" ? (
          <Group title={gt`Shutdown & sleep`}>
            <PowerSettings />
          </Group>
        ) : null}
        {section === "trash" ? <TrashSection /> : null}
        {section === "logs" ? <LogPanel onLeave={close} /> : null}
      </div>
    </div>
  );
}

function StudioSettingsButtonModule() {
  const gt = useGT();
  return (
    <Button
      type="button"
      size="icon-xs"
      variant="secondary"
      data-tip={gt`Studio Amethyst settings`}
      aria-label={gt`Studio Amethyst settings`}
      data-feature="studio-settings"
      onClick={openStudioSettings}
    >
      <AmethystSettingsIcon className="size-5" />
    </Button>
  );
}

export const StudioSettingsButton = studioModule(
  "StudioSettingsButton",
  StudioSettingsButtonModule,
);

/** The window itself, mounted once so it opens whichever sidebar is shown. */
function StudioSettingsHostModule() {
  const gt = useGT();
  const open = useStudioSettingsWindow((state) => state.open);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeStudioSettings()}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            <span className="flex items-center gap-2">
              <AmethystLogo className="size-6" />
              <StudioWordmark />
              <span>{gt`Settings`}</span>
            </span>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {open ? <StudioSettingsWindow close={closeStudioSettings} /> : null}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export const StudioSettingsHost = studioModule("StudioSettingsHost", StudioSettingsHostModule, {
  floating: true,
});
