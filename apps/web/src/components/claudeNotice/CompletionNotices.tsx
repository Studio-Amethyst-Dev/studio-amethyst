import { studioModule } from "./StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { Volume2Icon, VolumeXIcon } from "lucide-react";
import { useState } from "react";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { useProjects } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { unlockNotificationAudio } from "../../threadNotifications";
import { useAccountName } from "../claudeAccounts/names";
import { readStudioSettings, useStudioSettings } from "../claudeSettings/studioSettings";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Button } from "../ui/button";
import {
  type CompletionNotice,
  dismissNotices,
  setSoundOn,
  useCompletionNotices,
  useSoundOn,
} from "./store";

function Notice({ notice }: { readonly notice: CompletionNotice }) {
  const gt = useGT();
  // Read when the card appears, like its timer.
  const [seconds] = useState(() => readStudioSettings().noticeSeconds);
  const config = useAtomValue(serverEnvironment.configValueAtom(notice.environmentId));
  const entries = deriveProviderInstanceEntries(config?.providers ?? []);
  const entry = entries.find((candidate) => candidate.instanceId === notice.instanceId);
  const accountName = useAccountName();
  const model = entry?.models.find((candidate) => candidate.slug === notice.model)?.name;
  const project = useProjects().find(
    (candidate) =>
      candidate.environmentId === notice.environmentId && candidate.id === notice.projectId,
  )?.title;
  return (
    <button
      type="button"
      data-completion-notice=""
      onClick={() => {
        dismissNotices((other) => other.id === notice.id);
        notice.open();
      }}
    >
      <span className="flex items-center gap-2 text-xs opacity-80">
        {entry ? (
          <ProviderInstanceIcon
            driverKind={entry.driverKind}
            displayName={entry.displayName}
            accentColor={entry.accentColor}
            acpRegistryAgentId={entry.acpRegistryAgentId}
            acpRegistryIconUrl={entry.acpRegistryIconUrl}
            accountName={accountName(entry, entries)}
            className="size-4"
          />
        ) : null}
        <span className="min-w-0 truncate">
          {entry ? `${accountName(entry, entries)} · ` : ""}
          {model ?? notice.model}
        </span>
      </span>
      <span className="font-medium text-sm">{gt`AI has finished responding`}</span>
      <span className="truncate text-xs opacity-80">
        {project ? `${notice.threadTitle} · ${project}` : notice.threadTitle}
      </span>
      <span
        aria-hidden
        data-completion-notice-progress=""
        style={{ animationDuration: `${seconds}s` }}
      />
    </button>
  );
}

/** The cards in the bottom-right corner when a response finishes. */
function CompletionNoticesModule() {
  const notices = useCompletionNotices((state) => state.notices);
  const { noticePosition } = useStudioSettings();
  if (notices.length === 0) return null;
  return (
    <div data-completion-notices="" data-position={noticePosition} role="status">
      {notices.map((notice) => (
        <Notice key={notice.id} notice={notice} />
      ))}
    </div>
  );
}

function SoundToggleModule() {
  const gt = useGT();
  const on = useSoundOn();
  return (
    <Button
      type="button"
      size="icon-xs"
      variant="ghost"
      aria-pressed={on}
      data-feature="sound"
      data-tip={on ? gt`Mute sound` : gt`Turn sound on`}
      aria-label={on ? gt`Sound on` : gt`Sound muted`}
      onClick={() => {
        // The click is the gesture browsers ask for before playing audio.
        if (!on) unlockNotificationAudio();
        setSoundOn(!on);
      }}
    >
      {on ? <Volume2Icon /> : <VolumeXIcon />}
    </Button>
  );
}

export const CompletionNotices = studioModule("CompletionNotices", CompletionNoticesModule, {
  floating: true,
});
export const SoundToggle = studioModule("SoundToggle", SoundToggleModule);
