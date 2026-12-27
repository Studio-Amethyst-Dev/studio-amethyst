import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { StudioDiskSkill } from "@t3tools/contracts/studio";
import { useGT, useMessages } from "gt-react";
import { Trash2Icon } from "lucide-react";

import { readLocalApi } from "../../localApi";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";

const NONE: ReadonlyArray<StudioDiskSkill> = [];

/** The skills already in the agents' folders that the library did not put there. */
export function useDiskSkills(environmentId: EnvironmentId | null) {
  const query = useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.studioDiskSkills({ environmentId, input: {} }),
    useMessages(),
  );
  return {
    root: query.data?.root ?? null,
    skills: query.data?.skills ?? NONE,
    refresh: query.refresh,
  };
}

export function DiskSkills({
  environmentId,
  disk,
}: {
  readonly environmentId: EnvironmentId | null;
  readonly disk: ReturnType<typeof useDiskSkills>;
}) {
  const gt = useGT();
  const change = useAtomCommand(serverEnvironment.studioChangeDiskSkill, { reportFailure: false });
  const remove = gt`Delete`;

  const apply = async (skill: StudioDiskSkill, action: "enable" | "disable" | "remove") => {
    if (environmentId === null) return;
    if (
      action === "remove" &&
      !(await readLocalApi()?.dialogs.confirm(
        `${gt`Delete the skill ${{ name: skill.name }}?`}\n${skill.folder}`,
        { variant: "destructive" },
      ))
    ) {
      return;
    }
    const result = await change({ environmentId, input: { folder: skill.folder, action } });
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: gt`Could not change the skill.` });
    }
    disk.refresh();
  };

  return disk.skills.map((skill) => (
    <li key={skill.folder} className="flex flex-col gap-1.5 rounded-lg border bg-card p-2.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium text-sm">/{skill.name}</span>
        <Switch
          checked={skill.enabled}
          aria-label={gt`Enable ${{ name: skill.name }}`}
          onCheckedChange={(enabled) => void apply(skill, enabled ? "enable" : "disable")}
        />
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          data-tip={remove}
          aria-label={gt`Delete ${{ name: skill.name }}`}
          onClick={() => void apply(skill, "remove")}
        >
          <Trash2Icon />
        </Button>
      </div>
      {skill.description ? (
        <p className="line-clamp-2 text-muted-foreground text-xs">{skill.description}</p>
      ) : null}
      <Badge variant="outline" size="sm" className="self-start">
        {gt`On this computer`}
      </Badge>
    </li>
  ));
}
