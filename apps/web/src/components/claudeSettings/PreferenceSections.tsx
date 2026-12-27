import { useGT } from "gt-react";
import { useRef } from "react";

import { useAutoStore } from "../claudeAuto/store";
import { DEFAULT_SECTION_ORDER, updateSidebarLayout } from "../claudeSidebar/state";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { exportConfig, importConfig } from "./config";
import { Group, Hint, NumberField, SelectField, SliderField, SwitchField } from "./fields";
import { spotlight } from "./spotlight";
import {
  STUDIO_RANGES,
  type StudioSettings,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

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
        <SelectField<StudioSettings["pinnedMode"]>
          label={gt`Pinned entries`}
          value={studio.pinnedMode}
          options={[
            { value: "combined", label: gt`One “Pinned” section` },
            { value: "split", label: gt`Projects and discussions apart` },
          ]}
          onChange={(pinnedMode) => writeStudioSettings({ pinnedMode })}
        />
        <SelectField<string>
          label={gt`Most pinned entries shown`}
          value={String(studio.pinnedVisible)}
          options={[...new Set([0, 3, 5, 10, 15, 20, 30, 50, studio.pinnedVisible])]
            .toSorted((left, right) => left - right)
            .map((value) => ({
              value: String(value),
              label: value === 0 ? gt`Unlimited (∞)` : String(value),
            }))}
          onChange={(value) => writeStudioSettings({ pinnedVisible: Number(value) })}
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
              pinnedOrder: [],
            }));
            toastManager.add({ type: "success", title: gt`Sidebar order reset` });
          }}
        >
          {gt`Reset the sidebar order`}
        </Button>
      </Group>
      <HighlightSettings />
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

function HighlightSettings() {
  const gt = useGT();
  const studio = useStudioSettings();
  const colors = [
    { value: "#facc15", label: gt`Bright yellow` },
    { value: "#a855f7", label: gt`Neon violet` },
    { value: "#22c55e", label: gt`Emerald green` },
    { value: "#06b6d4", label: gt`Cyan blue` },
  ];
  return (
    <div data-feature="highlight-settings">
      <Group title={gt`Highlight & guide`}>
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={gt`Frame color`}
        >
          {colors.map((color) => (
            <Button
              key={color.value}
              type="button"
              size="xs"
              variant={studio.highlightColor === color.value ? "secondary" : "outline"}
              aria-pressed={studio.highlightColor === color.value}
              onClick={() => writeStudioSettings({ highlightColor: color.value })}
            >
              <span className="size-3 rounded-full" style={{ background: color.value }} />
              {color.label}
            </Button>
          ))}
          <label className="flex items-center gap-1 text-xs">
            {gt`Custom`}
            <input
              type="color"
              value={studio.highlightColor}
              onChange={(event) => writeStudioSettings({ highlightColor: event.target.value })}
            />
          </label>
        </div>
        <SliderField
          label={gt`Display time`}
          value={studio.highlightSeconds}
          min={STUDIO_RANGES.highlightSeconds[0]}
          max={STUDIO_RANGES.highlightSeconds[1]}
          step={1}
          shown={`${studio.highlightSeconds} s`}
          onChange={(highlightSeconds) => writeStudioSettings({ highlightSeconds })}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(event) => spotlight(event.currentTarget)}
        >
          {gt`Preview the frame`}
        </Button>
      </Group>
    </div>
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
          checked={store.watchdog.restartMine !== false}
          onChange={(restartMine) => setWatchdog({ restartMine })}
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
