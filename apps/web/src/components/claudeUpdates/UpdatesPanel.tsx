import { STUDIO_VERSION, STUDIO_VERSION_LABEL } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";
import { HistoryIcon } from "lucide-react";

import { readLocalApi } from "../../localApi";
import { RelaunchButton } from "../claudeMods/Relaunch";
import { Group, Hint } from "../claudeSettings/fields";
import { Button } from "../ui/button";
import { useCheckUpdates, useUpdateActions } from "./actions";
import { useUpdates } from "./store";

export function UpdatesPanel() {
  const gt = useGT();
  const { status, busy, installed } = useUpdates();
  const check = useCheckUpdates();
  const { install, rollback } = useUpdateActions();

  const component = (target: "studio" | "t3", title: string) => {
    const entry = status?.[target];
    const current = entry?.current ?? (target === "studio" ? STUDIO_VERSION : null);
    const available = entry?.available;
    return (
      <Group title={title}>
        <p>
          {current === null
            ? gt`Checking for updates…`
            : gt`Installed version: ${{
                version:
                  current === STUDIO_VERSION ? `${STUDIO_VERSION_LABEL} (${current})` : current,
              }}`}
        </p>
        {available ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 text-primary">
              {gt`Version ${{ version: available.version }} is available`}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-tip={gt`Release notes`}
              onClick={() => void readLocalApi()?.shell.openExternal(available.url)}
            >
              {gt`Release notes`}
            </Button>
            {status?.canInstall ? (
              <Button
                type="button"
                size="sm"
                data-tip={gt`Install this update`}
                disabled={busy}
                onClick={() => void install([target])}
              >
                {gt`Update now`}
              </Button>
            ) : null}
          </div>
        ) : entry && !status.checkFailed ? (
          <Hint>{gt`Up to date.`}</Hint>
        ) : null}
      </Group>
    );
  };

  return (
    <div data-feature="updates" className="flex flex-col gap-4 text-sm">
      {component("studio", "Studio Amethyst")}
      {component("t3", "T3 Code")}
      {status?.checkFailed ? (
        <Hint>{gt`GitHub could not be reached. Try again later.`}</Hint>
      ) : null}
      {status && !status.canInstall ? (
        <Hint>{gt`This install cannot update itself. Download the release from its page.`}</Hint>
      ) : null}
      {busy ? (
        <p role="status">{gt`Updating… keep Studio Amethyst open. This can take several minutes.`}</p>
      ) : null}
      {installed ? <RelaunchButton /> : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        data-tip={gt`Check again`}
        disabled={busy}
        onClick={() => void check()}
      >
        {gt`Check for updates`}
      </Button>
      <Group title={gt`T3 Code history & restore`}>
        {status && status.restorePoints.length === 0 ? (
          <Hint>{gt`A restore point is added before each update.`}</Hint>
        ) : null}
        <ul className="flex flex-col gap-2">
          {status?.restorePoints.map((point) => (
            <li key={point.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
              <span className="min-w-0 flex-1">
                <span className="font-medium">T3 Code {point.t3Version}</span>
                <span className="block text-muted-foreground text-xs">
                  {/* oxlint-disable-next-line t3code/no-untranslated-copy -- product name */}
                  {`${new Date(point.at).toLocaleString()} · Studio ${point.studioVersion}`}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-tip={gt`Go back to this point`}
                disabled={busy || !status.canInstall}
                onClick={() => void rollback(point)}
              >
                <HistoryIcon />
                {gt`Restore this T3 Code update`}
              </Button>
            </li>
          ))}
        </ul>
      </Group>
    </div>
  );
}
