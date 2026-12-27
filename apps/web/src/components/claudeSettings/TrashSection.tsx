import { useGT } from "gt-react";

import { Button } from "../ui/button";
import { Group, Hint, NumberField, SwitchField } from "./fields";
import { STUDIO_RANGES, useStudioSettings, writeStudioSettings } from "./studioSettings";

export function TrashSection() {
  const gt = useGT();
  const { trashEnabled, trashDays } = useStudioSettings();
  return (
    <div data-feature="trash-settings" className="flex flex-col gap-4">
      <Group title={gt`Trash & deletion`}>
        <SwitchField
          label={gt`Send to “Recently deleted”`}
          checked={trashEnabled}
          onChange={(next) => writeStudioSettings({ trashEnabled: next })}
        />
        <Hint>{gt`Off: “Delete” erases for good, after a confirmation.`}</Hint>
        <NumberField
          label={gt`Erase automatically after (days)`}
          value={trashDays}
          min={STUDIO_RANGES.trashDays[0]}
          max={STUDIO_RANGES.trashDays[1]}
          onChange={(next) => writeStudioSettings({ trashDays: next })}
        />
        <div className="flex flex-wrap gap-1">
          {[1, 7, 14, 30, 60, 90].map((days) => (
            <Button
              key={days}
              type="button"
              size="xs"
              variant={trashDays === days ? "secondary" : "outline"}
              aria-pressed={trashDays === days}
              onClick={() => writeStudioSettings({ trashDays: days })}
            >
              {days}
            </Button>
          ))}
        </div>
        <Hint>{gt`The trash belongs to this device: other devices still show these items until they are erased.`}</Hint>
      </Group>
    </div>
  );
}
