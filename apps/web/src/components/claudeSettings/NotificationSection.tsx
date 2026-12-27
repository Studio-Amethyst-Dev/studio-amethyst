import { useGT } from "gt-react";
import { useRef } from "react";

import { canShowSystemNotifications, showSystemNotification } from "../../systemNotifications";
import { playAlertTone, unlockNotificationAudio } from "../../threadNotifications";
import { openLogCenter } from "../claudeLogs/hub";
import { ringAlert } from "../claudeNotice/alerts";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Group, Hint, SelectField, SliderField, SwitchField } from "./fields";
import { CUSTOM_SOUND_KEY, saveCustomSound } from "./sounds";
import {
  ALERT_KINDS,
  type AlertKind,
  type AlertSetting,
  SOUND_IDS,
  type SoundId,
  STUDIO_RANGES,
  type StudioSettings,
  useStudioSettings,
  writeStudioSettings,
} from "./studioSettings";

/** The click is the gesture browsers ask for before playing audio. */
function afterUnlock(play: () => void) {
  unlockNotificationAudio();
  // A context opened by this click is running one frame later.
  requestAnimationFrame(play);
}

export function NotificationSection() {
  const gt = useGT();
  const studio = useStudioSettings();
  const file = useRef<HTMLInputElement>(null);
  /** The alert the next picked file is for; null for the general sound. */
  const target = useRef<AlertKind | null>(null);
  const soundNames: Record<SoundId, string> = {
    chime: gt`Soft chime`,
    crystal: gt`Crystal bell`,
    beep: gt`Futuristic double beep`,
    alert: gt`Low alert`,
    chord: gt`Synth chord`,
    discreet: gt`Discreet ping`,
    bell: gt`Zen bell`,
    custom: gt`My own file…`,
  };
  const sounds = SOUND_IDS.map((value) => ({ value, label: soundNames[value] }));
  const alertNames: Record<AlertKind, string> = {
    done: gt`Response finished`,
    choice: gt`AI choice request`,
    sessionLimit: gt`Session limit reached`,
    sessionReset: gt`Session limit renewed`,
    weeklyLimit: gt`Weekly limit reached`,
    weeklyReset: gt`Weekly limit renewed`,
    queueStart: gt`Prompt queue started`,
    queueEnd: gt`Prompt queue finished`,
    error: gt`Essential logs`,
    secondaryLog: gt`Secondary logs`,
  };

  const setAlert = (kind: AlertKind, patch: Partial<AlertSetting>) =>
    writeStudioSettings({
      alerts: { ...studio.alerts, [kind]: { ...studio.alerts[kind], ...patch } },
    });
  const pickFile = (kind: AlertKind | null) => {
    target.current = kind;
    file.current?.click();
  };
  const importSound = async (picked: File | undefined) => {
    if (!picked) return;
    const kind = target.current;
    const key = kind === null ? CUSTOM_SOUND_KEY : `${CUSTOM_SOUND_KEY}:${kind}`;
    if ((await saveCustomSound(picked, key)) === null) {
      toastManager.add({ type: "error", title: gt`Pick an .mp3, .wav or .ogg file under 1.5 MB.` });
      return;
    }
    if (kind === null) writeStudioSettings({ sound: "custom" });
    else setAlert(kind, { sound: "custom" });
    afterUnlock(() => playAlertTone(kind ?? "done", true));
  };

  // Straight to Windows, whatever the alerts and the window's focus say.
  const testSystemNotification = async () => {
    if (!canShowSystemNotifications() && typeof Notification !== "undefined") {
      await Notification.requestPermission();
    }
    if (!canShowSystemNotifications()) {
      toastManager.add({ type: "error", title: gt`Notifications are blocked for this app.` });
      return;
    }
    const shown = showSystemNotification("Studio Amethyst", {
      body: gt`This is a test.`,
      tag: "studio-test",
    });
    shown.addEventListener("click", () => openLogCenter());
  };

  const alertRow = (kind: AlertKind) => (
    <div key={kind} className="flex flex-col gap-1 border-b pb-2 last:border-b-0">
      <span className="font-medium">{alertNames[kind]}</span>
      <SelectField<AlertSetting["mode"]>
        label={gt`Alert me with`}
        value={studio.alerts[kind].mode}
        options={[
          { value: "both", label: gt`Sound and notification` },
          { value: "sound", label: gt`Sound only` },
          { value: "notification", label: gt`Notification only` },
          { value: "off", label: gt`Nothing (off)` },
        ]}
        onChange={(mode) => setAlert(kind, { mode })}
      />
      <SelectField<AlertSetting["sound"]>
        label={gt`Its sound`}
        value={studio.alerts[kind].sound}
        options={[{ value: "default", label: gt`General sound` }, ...sounds]}
        onChange={(sound) => {
          setAlert(kind, { sound });
          if (sound === "custom") pickFile(kind);
        }}
      />
      {kind === "error" || kind === "secondaryLog" ? (
        <SelectField<string>
          label={gt`Time on screen`}
          value={String(studio.alerts[kind].seconds ?? 0)}
          options={[
            ...[2, 5, 7, 10, 15, 20, 30].map((value) => ({
              value: String(value),
              label: `${value} s`,
            })),
            { value: "0", label: gt`Until clicked` },
          ]}
          onChange={(seconds) => setAlert(kind, { seconds: Number(seconds) })}
        />
      ) : null}
      <div className="flex justify-end gap-2">
        {studio.alerts[kind].sound === "custom" ? (
          <Button type="button" size="xs" variant="ghost" onClick={() => pickFile(kind)}>
            {gt`Change the file`}
          </Button>
        ) : null}
        <Button
          type="button"
          size="xs"
          variant="outline"
          aria-label={gt`Test ${{ name: alertNames[kind] }}`}
          onClick={() =>
            afterUnlock(() =>
              ringAlert(
                kind,
                {
                  title: alertNames[kind],
                  body: gt`This is a test.`,
                  ...(kind === "error" || kind === "secondaryLog"
                    ? { action: { label: gt`View logs`, run: () => openLogCenter() } }
                    : {}),
                },
                true,
              ),
            )
          }
        >
          {gt`Test`}
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <Group title={gt`General sound`}>
        <SelectField<SoundId>
          label={gt`Sound`}
          value={studio.sound}
          options={sounds}
          onChange={(sound) => {
            writeStudioSettings({ sound });
            if (sound === "custom") pickFile(null);
          }}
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
          <Button type="button" size="sm" variant="outline" onClick={() => pickFile(null)}>
            {gt`Import my own audio file`}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              writeStudioSettings({
                alerts: Object.fromEntries(
                  ALERT_KINDS.map((kind) => [kind, { ...studio.alerts[kind], sound: "default" }]),
                ) as StudioSettings["alerts"],
              })
            }
          >
            {gt`Apply this sound to every alert`}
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
      <Group title={gt`Log alerts`}>
        {(["error", "secondaryLog"] as const).map(alertRow)}
        <Hint>{gt`Essential logs are real failures. Secondary logs are diagnostics that block nothing, such as a connector that is not installed.`}</Hint>
      </Group>
      <Group title={gt`Alerts`}>
        <SwitchField
          label={gt`AI choice request`}
          checked={studio.alerts.choice.mode !== "off"}
          onChange={(on) => setAlert("choice", { mode: on ? "both" : "off" })}
        />
        {ALERT_KINDS.filter((kind) => kind !== "error" && kind !== "secondaryLog").map(alertRow)}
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
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-tip={gt`Test the notification`}
          onClick={testSystemNotification}
        >
          {gt`Test the notification`}
        </Button>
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
