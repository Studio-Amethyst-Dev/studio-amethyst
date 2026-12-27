import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  CircleCheckIcon,
  DownloadIcon,
  PencilRulerIcon,
  PlayIcon,
  SquareIcon,
  UnlinkIcon,
} from "lucide-react";

import { downloadText } from "../claudeProject/documents";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { projectOfKey, useModFolder, useModProjects } from "./modProjects";
import { type Mod, MOD_EXTENSION, modFile, setTestedMod, useMods, useTestedModIds } from "./mods";

/** The quick actions of one mod being made, under its project in the sidebar. */
export function ModActions({ projectKey }: { readonly projectKey: string }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [links, setLinks] = useModProjects();
  const mods = useMods();
  const testedIds = useTestedModIds();
  const folder = useModFolder();
  const id = links[projectKey];
  if (id === undefined) return null;
  const stored = mods.find((entry) => entry.mod.id === id)?.mod;
  const testing = testedIds.includes(id);

  /** The manifest as the folder has it now: the agent may have just changed it. */
  const current = async (): Promise<Mod | null> => {
    const project = projectOfKey(projectKey);
    const read = project ? await folder.read(project.environmentId, project.workspaceRoot) : null;
    if (read && "error" in read) {
      toastManager.add({ type: "error", title: read.error });
      return null;
    }
    return read?.mod ?? stored ?? null;
  };

  const actions = [
    {
      label: testing ? gt`Stop the live test` : gt`Test the mod live`,
      Icon: testing ? SquareIcon : PlayIcon,
      run: async () => {
        if (testing) return setTestedMod(id, null);
        const mod = await current();
        if (!mod) return;
        // The link follows a manifest whose id was changed.
        setLinks((previous) => ({ ...previous, [projectKey]: mod.id }));
        setTestedMod(mod.id, mod);
        toastManager.add({ type: "success", title: gt`“${{ name: mod.name }}” is running.` });
      },
    },
    {
      label: gt`Edit manifest, panel and commands`,
      Icon: PencilRulerIcon,
      run: async () => {
        const mod = await current();
        if (mod) await navigate({ to: "/mods", search: { mod: mod.id } });
      },
    },
    {
      label: gt`Check the mod is valid`,
      Icon: CircleCheckIcon,
      run: async () => {
        const mod = await current();
        if (mod)
          toastManager.add({ type: "success", title: gt`“${{ name: mod.name }}” is valid.` });
      },
    },
    {
      label: gt`Export to publish (.amethystmod)`,
      Icon: DownloadIcon,
      run: async () => {
        const mod = await current();
        if (mod) downloadText(`${mod.id}${MOD_EXTENSION}`, modFile(mod));
      },
    },
    {
      label: gt`Move back to Projects`,
      Icon: UnlinkIcon,
      run: async () => {
        setTestedMod(id, null);
        setLinks(({ [projectKey]: _removed, ...rest }) => rest);
      },
    },
  ];

  return (
    <div className="flex gap-0.5 ps-8" role="group" aria-label={gt`Mod tools`}>
      {actions.map(({ label, Icon, run }) => (
        <Button
          key={label}
          type="button"
          size="icon-xs"
          variant="ghost"
          data-tip={label}
          aria-label={label}
          onClick={() => void run()}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );
}
