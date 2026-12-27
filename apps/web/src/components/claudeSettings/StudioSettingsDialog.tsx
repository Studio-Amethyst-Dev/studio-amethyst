import { BillingSection } from "./BillingSection";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useGT } from "gt-react";
import { useState } from "react";

import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { ModWorkshop } from "../claudeMods/ModWorkshop";
import { PowerSettings } from "../claudePower/PowerSettings";
import { AmethystSettingsIcon } from "./AmethystSettingsIcon";
import { AppearanceSection } from "./AppearanceSection";
import { ChangelogSection } from "./ChangelogSection";
import { CompactionSection } from "./CompactionSection";
import { DataSection } from "./DataSection";
import { Group } from "./fields";
import { NotificationSection } from "./NotificationSection";
import { LayoutSection, WatchdogSection } from "./PreferenceSections";
import { StartupSection } from "./StartupSection";
import { TrashSection } from "./TrashSection";

export type SectionId =
  | "changelog"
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
  | "trash";

function StudioSettingsWindow({ close }: { readonly close: () => void }) {
  const gt = useGT();
  const [section, setSection] = useState<SectionId>("changelog");
  const sections: ReadonlyArray<{ readonly id: SectionId; readonly label: string }> = [
    { id: "changelog", label: gt`What's new & guide · v1.0` },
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
        {section === "startup" ? <StartupSection /> : null}
        {section === "appearance" ? <AppearanceSection /> : null}
        {section === "data" ? <DataSection /> : null}
        {section === "mods" ? <ModWorkshop /> : null}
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
      </div>
    </div>
  );
}

function StudioSettingsButtonModule() {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="icon-xs"
        variant="secondary"
        data-tip={gt`Studio Amethyst settings`}
        aria-label={gt`Studio Amethyst settings`}
        data-feature="studio-settings"
        onClick={() => setOpen(true)}
      >
        <AmethystSettingsIcon className="size-5" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{gt`Studio Amethyst settings`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {open ? <StudioSettingsWindow close={() => setOpen(false)} /> : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export const StudioSettingsButton = studioModule(
  "StudioSettingsButton",
  StudioSettingsButtonModule,
);
