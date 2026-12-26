import { useGT } from "gt-react";
import { useRef } from "react";

import { playCompletionChime, unlockNotificationAudio } from "../../threadNotifications";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Group, Hint, SelectField, SliderField } from "./fields";
import { saveCustomSound } from "./sounds";
import {
  STUDIO_RANGES,
  type StudioSettings,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

export function NotificationSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const file = useRef<HTMLInputElement>(null);
  const test = () => {
    // The click is the gesture browsers ask for before playing audio.
    unlockNotificationAudio();
    // A context opened by this click is running one frame later.
    requestAnimationFrame(() => playCompletionChime(true));
  };

  const importSound = async (picked: File | undefined) => {
    if (!picked) return;
    if ((await saveCustomSound(picked)) === null) {
      toastManager.add({ type: "error", title: gt`Pick an .mp3, .wav or .ogg file under 1.5 MB.` });
      return;
    }
    writeStudioSettings({ sound: "custom" });
    test();
  };

  return (
    <>
      <Group title={gt`Notification sound`}>
        <SelectField<StudioSettings["sound"]>
          label={gt`Sound`}
          value={studio.sound}
          options={[
            { value: "chime", label: gt`Soft chime (default)` },
            { value: "crystal", label: gt`Crystal beep` },
            { value: "chord", label: gt`Deep chord` },
            { value: "bell", label: gt`Zen bell` },
            { value: "custom", label: gt`My own file` },
          ]}
          onChange={(sound) => writeStudioSettings({ sound })}
        />
        <SliderField
          label={gt`Volume`}
          value={studio.volume}
          min={STUDIO_RANGES.volume[0]}
          max={STUDIO_RANGES.volume[1]}
          step={0.05}
          shown={`${Math.round(studio.volume * 100)} %`}
          onChange={(volume) => writeStudioSettings({ volume })}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => file.current?.click()}>
            {gt`Import my own audio file`}
          </Button>
          <Button type="button" size="sm" onClick={test}>
            {gt`Test the sound`}
          </Button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".mp3,.wav,.ogg"
          hidden
          onChange={(event) => {
            void importSound(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <Hint>{gt`The speaker button above the sidebar mutes every sound.`}</Hint>
      </Group>
      <Group title={gt`Popup`}>
        <SliderField
          label={gt`Time on screen`}
          value={studio.noticeSeconds}
          min={STUDIO_RANGES.noticeSeconds[0]}
          max={STUDIO_RANGES.noticeSeconds[1]}
          step={1}
          shown={`${studio.noticeSeconds} s`}
          onChange={(noticeSeconds) => writeStudioSettings({ noticeSeconds })}
        />
        <SelectField<StudioSettings["noticePosition"]>
          label={gt`Position`}
          value={studio.noticePosition}
          options={[
            { value: "bottom-right", label: gt`Bottom right` },
            { value: "bottom-left", label: gt`Bottom left` },
            { value: "top-right", label: gt`Top right` },
          ]}
          onChange={(noticePosition) => writeStudioSettings({ noticePosition })}
        />
      </Group>
      <Group title={gt`Windows notifications`}>
        <SelectField<StudioSettings["systemNotifications"]>
          label={gt`Show them`}
          value={studio.systemNotifications}
          options={[
            { value: "t3", label: gt`As set in T3 Code` },
            { value: "background", label: gt`When the window is in the background` },
            { value: "always", label: gt`Always` },
            { value: "off", label: gt`Never` },
          ]}
          onChange={(systemNotifications) => {
            if (systemNotifications !== "off" && typeof Notification !== "undefined") {
              void Notification.requestPermission();
            }
            writeStudioSettings({ systemNotifications });
          }}
        />
      </Group>
    </>
  );
}
