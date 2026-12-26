import { useGT } from "gt-react";
import { useRef } from "react";

import { useAutoStore } from "../claudeAuto/store";
import { DEFAULT_SECTION_ORDER, updateSidebarLayout } from "../claudeSidebar/state";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { exportConfig, importConfig } from "./config";
import { Group, Hint, NumberField, SwitchField } from "./fields";
import { STUDIO_RANGES, useStudioSettings, writeStudioSettings } from "./studioSettings";

export function LayoutSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const range = (key: keyof typeof STUDIO_RANGES) => ({
    min: STUDIO_RANGES[key][0],
    max: STUDIO_RANGES[key][1],
  });
  return (
    <>
      <Group title={gt`Studio sidebar`}>
        <NumberField
          label={gt`Entries in Recents`}
          value={studio.recentEntries}
          {...range("recentEntries")}
          onChange={(recentEntries) => writeStudioSettings({ recentEntries })}
        />
        <NumberField
          label={gt`Pinned entries before scrolling (0 = unlimited)`}
          value={studio.pinnedVisible}
          {...range("pinnedVisible")}
          onChange={(pinnedVisible) => writeStudioSettings({ pinnedVisible })}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            updateSidebarLayout((layout) => ({
              ...layout,
              sections: DEFAULT_SECTION_ORDER,
              projectOrder: [],
              threadOrder: [],
            }));
            toastManager.add({ type: "success", title: gt`Sidebar order reset` });
          }}
        >
          {gt`Reset the sidebar order`}
        </Button>
      </Group>
      <Group title={gt`Pickers & typing`}>
        <NumberField
          label={gt`Recent models shown`}
          value={studio.recentModels}
          {...range("recentModels")}
          onChange={(recentModels) => writeStudioSettings({ recentModels })}
        />
        <NumberField
          label={gt`Longest quoted reply (characters)`}
          value={studio.quoteChars}
          step={100}
          {...range("quoteChars")}
          onChange={(quoteChars) => writeStudioSettings({ quoteChars })}
        />
        <SwitchField
          label={gt`Autocomplete commands with /`}
          checked={studio.slashMenu}
          onChange={(slashMenu) => writeStudioSettings({ slashMenu })}
        />
        <SwitchField
          label={gt`Autocomplete files with @`}
          checked={studio.mentionMenu}
          onChange={(mentionMenu) => writeStudioSettings({ mentionMenu })}
        />
        <SwitchField
          label={gt`Autocomplete pull requests with #`}
          checked={studio.hashMenu}
          onChange={(hashMenu) => writeStudioSettings({ hashMenu })}
        />
      </Group>
    </>
  );
}

const readStorage = (key: string) => window.localStorage.getItem(key);

export function WatchdogSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const { store, setWatchdog } = useAutoStore();
  const file = useRef<HTMLInputElement>(null);

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([exportConfig(readStorage)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "t3-studio-config.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const restore = async (picked: File | undefined) => {
    if (!picked) return;
    let restored = false;
    try {
      restored = importConfig(await picked.text(), window.localStorage);
    } catch {
      // A full storage or an unreadable file: said below.
    }
    // Every surface reads its own key, so a reload is the one way to apply them all.
    if (restored) window.location.reload();
    else toastManager.add({ type: "error", title: gt`This is not a Studio configuration file.` });
  };

  return (
    <>
      <Group title={gt`Watchdog & queue`}>
        <SwitchField
          label={gt`Watch for loops and freezes`}
          checked={store.watchdog.enabled}
          onChange={(enabled) => setWatchdog({ enabled })}
        />
        <NumberField
          label={gt`Silence before a freeze (seconds)`}
          value={store.watchdog.stallSeconds}
          min={10}
          max={3600}
          onChange={(stallSeconds) => setWatchdog({ stallSeconds })}
        />
        <NumberField
          label={gt`Automatic retries`}
          value={studio.maxRetries}
          min={STUDIO_RANGES.maxRetries[0]}
          max={STUDIO_RANGES.maxRetries[1]}
          onChange={(maxRetries) => writeStudioSettings({ maxRetries })}
        />
        <SwitchField
          label={gt`Also restart my own messages when they freeze`}
          checked={store.watchdog.restartManual}
          onChange={(restartManual) => setWatchdog({ restartManual })}
        />
      </Group>
      <Group title={gt`Studio configuration`}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={download}>
            {gt`Export (JSON)`}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => file.current?.click()}>
            {gt`Import (JSON)`}
          </Button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".json"
          hidden
          onChange={(event) => {
            void restore(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Hint>
          {gt`Settings, budgets and sidebar layout of this device. No discussion, account or key is included.`}
        </Hint>
      </Group>
    </>
  );
}
