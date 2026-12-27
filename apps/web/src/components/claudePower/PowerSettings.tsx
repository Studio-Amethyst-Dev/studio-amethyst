import { useGT } from "gt-react";
import { useState } from "react";

import { Hint, NumberField, SelectField } from "../claudeSettings/fields";
import { useStudioSettings, writeStudioSettings } from "../claudeSettings/studioSettings";

const PRESETS = [0, 30, 120, 300];

/** The action and delay, shown under the switch and in the Studio settings. */
export function PowerSettings() {
  const gt = useGT();
  const { powerAction, powerDelaySeconds: delay } = useStudioSettings();
  const [custom, setCustom] = useState(() => !PRESETS.includes(delay));
  const [unit, setUnit] = useState<"s" | "min">(() =>
    delay >= 60 && delay % 60 === 0 ? "min" : "s",
  );
  const perUnit = unit === "min" ? 60 : 1;
  const save = (powerDelaySeconds: number) => writeStudioSettings({ powerDelaySeconds });
  return (
    <>
      <SelectField
        label={gt`Action`}
        value={powerAction}
        options={[
          { value: "sleep", label: gt`Put the PC to sleep` },
          { value: "shutdown", label: gt`Shut down the PC` },
        ]}
        onChange={(next) => writeStudioSettings({ powerAction: next })}
      />
      <SelectField
        label={gt`Delay after the end`}
        value={custom ? "custom" : String(delay)}
        options={[
          { value: "0", label: gt`Immediately (5 s to cancel)` },
          { value: "30", label: gt`30 seconds` },
          { value: "120", label: gt`2 minutes` },
          { value: "300", label: gt`5 minutes` },
          { value: "custom", label: gt`Custom` },
        ]}
        onChange={(next) => {
          setCustom(next === "custom");
          if (next !== "custom") save(Number(next));
        }}
      />
      {custom ? (
        <>
          <NumberField
            label={gt`Custom delay`}
            value={Math.round((delay / perUnit) * 100) / 100}
            min={0}
            max={86_400 / perUnit}
            onChange={(value) => save(Math.round(value * perUnit))}
          />
          <SelectField
            label={gt`Unit`}
            value={unit}
            options={[
              { value: "s", label: gt`Seconds` },
              { value: "min", label: gt`Minutes` },
            ]}
            onChange={setUnit}
          />
        </>
      ) : null}
      <Hint>
        {gt`Applies to the computer that runs the environment. It waits for every reply, question, background task and started prompt queue there.`}
      </Hint>
    </>
  );
}
