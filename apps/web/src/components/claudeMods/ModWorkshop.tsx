import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { DownloadIcon, PencilIcon, PlusIcon, PuzzleIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { readLocalApi } from "../../localApi";
import { useProjects } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { primaryServerConfigAtom } from "../../state/server";
import { downloadText } from "../claudeProject/documents";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Group, Hint } from "../claudeSettings/fields";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { useSidebar } from "../ui/sidebar";
import { Switch } from "../ui/switch";
import { ModEditor } from "./ModEditor";
import { projectOfKey, useModFolder, useModProjects } from "./modProjects";
import {
  githubRawUrl,
  type InstalledMod,
  MAX_MOD_BYTES,
  type Mod,
  modId,
  MOD_EXTENSION,
  modFile,
  parseModFile,
  removeMod,
  runningMods,
  saveMod,
  useMods,
  useTestedModIds,
} from "./mods";
import { useProblemText } from "./problems";
import { RelaunchBanner, RelaunchButton } from "./Relaunch";

/** What a mod would bring, so it can be judged before it is switched on. */
function useContents() {
  const gt = useGT();
  return (mod: Mod) =>
    [
      mod.css ? gt`theme` : null,
      mod.panel ? gt`panel` : null,
      mod.systemPrompt ? gt`system prompt` : null,
      ...[...(mod.commands ?? []), ...(mod.skills ?? [])].map((entry) => `/${entry.name}`),
    ]
      .filter((part) => part !== null)
      .join(" · ");
}

function ModCard(props: { readonly entry: InstalledMod; readonly onEdit: () => void }) {
  const gt = useGT();
  const contents = useContents();
  const { mod, enabled } = props.entry;
  const remove = async () => {
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Delete the mod “${{ name: mod.name }}”? Export it first to keep a copy.`,
    );
    if (confirmed) removeMod(mod.id);
  };
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">
          {mod.name}
          <span className="text-muted-foreground text-xs">
            {` ${mod.version}${mod.author ? ` · ${mod.author}` : ""}`}
          </span>
        </span>
        <Switch
          size="sm"
          data-tip={gt`Enable or disable`}
          aria-label={gt`Enable ${{ name: mod.name }}`}
          checked={enabled}
          onCheckedChange={(checked) => saveMod(mod, checked)}
        />
      </div>
      {mod.description ? <p className="text-xs">{mod.description}</p> : null}
      <p className="break-words text-muted-foreground text-xs">{contents(mod)}</p>
      <div className="flex gap-1">
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-tip={gt`Edit this mod`}
          onClick={props.onEdit}
        >
          <PencilIcon />
          {gt`Edit`}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-tip={gt`Export this mod`}
          onClick={() => downloadText(`${mod.id}${MOD_EXTENSION}`, modFile(mod))}
        >
          <DownloadIcon />
          {gt`Export`}
        </Button>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-tip={gt`Delete this mod`}
          onClick={() => void remove()}
        >
          <Trash2Icon />
          {gt`Delete`}
        </Button>
      </div>
    </div>
  );
}

function ModImport({ mods }: { readonly mods: ReadonlyArray<InstalledMod> }) {
  const gt = useGT();
  const problemText = useProblemText();
  const contents = useContents();
  const [link, setLink] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const install = async (text: string) => {
    const parsed = parseModFile(text);
    if ("problem" in parsed) return setStatus(problemText(parsed.problem));
    const { mod } = parsed;
    if (
      mods.some((entry) => entry.mod.id === mod.id) &&
      !(await readLocalApi()?.dialogs.confirm(
        gt`A mod “${{ name: mod.name }}” is already installed. Replace it?`,
      ))
    ) {
      return;
    }
    // Switched off: its prompts reach the agent only once you have read what it brings.
    setStatus(
      saveMod(mod, false)
        ? gt`Installed “${{ name: mod.name }}”, switched off. It brings: ${{ contents: contents(mod) }}`
        : gt`This mod could not be kept: storage is full.`,
    );
  };

  const fromFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_MOD_BYTES) return setStatus(problemText("tooLarge"));
    void file.text().then(install);
  };

  const fromLink = async () => {
    const url = githubRawUrl(link);
    if (url === null) return setStatus(gt`Paste a GitHub link to a .amethystmod file.`);
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(String(response.status));
      await install((await response.text()).slice(0, MAX_MOD_BYTES + 1));
      setLink("");
    } catch {
      setStatus(gt`The file could not be downloaded. Check that the link is public.`);
    }
    setBusy(false);
  };

  return (
    <Group title={gt`Install a mod`}>
      <label
        className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-muted-foreground text-xs"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          fromFile(event.dataTransfer.files[0]);
        }}
      >
        {gt`Drop a .amethystmod file here, or choose one`}
        <input
          type="file"
          data-tip={gt`Install from file`}
          accept={`${MOD_EXTENSION},.json`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            fromFile(file);
          }}
        />
      </label>
      <div className="flex gap-2">
        <Input
          size="sm"
          dir="ltr"
          className="min-w-0 flex-1"
          aria-label={gt`GitHub link`}
          placeholder="https://github.com/…/mod.amethystmod"
          value={link}
          onChange={(event) => setLink(event.target.value)}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-tip={gt`Install from link`}
          disabled={busy || !link.trim()}
          onClick={() => void fromLink()}
        >
          {gt`Install`}
        </Button>
      </div>
      {status ? (
        <p role="status" className="text-xs">
          {status}
        </p>
      ) : null}
    </Group>
  );
}

/** A new mod folder, or an existing folder turned into a mod. */
function ModCreate() {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects();
  const environmentId = usePrimaryEnvironmentId();
  const config = useAtomValue(primaryServerConfigAtom);
  const folder = useModFolder();
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string | null>(null);
  const [existing, setExisting] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const parentDir = parent ?? (config?.settings.addProjectBaseDirectory || "~");

  const open = async (path: string, createFolder: boolean) => {
    if (environmentId === null) return;
    setBusy(true);
    setStatus(null);
    const same = (value: string) =>
      value
        .replace(/[\\/]+$/, "")
        .replaceAll("\\", "/")
        .toLowerCase();
    const known = projects.find(
      (project) =>
        project.environmentId === environmentId && same(project.workspaceRoot) === same(path),
    );
    const result = await folder.open(environmentId, path, known?.id ?? null, createFolder);
    setBusy(false);
    if ("error" in result) return setStatus(result.error);
    const projectId = result.key.split(":")[2]!;
    await navigate({
      to: "/project/$environmentId/$projectId",
      params: { environmentId, projectId },
    });
  };
  const browse = async (keep: (path: string) => void) => {
    const picked = await window.desktopBridge?.pickFolder().catch(() => null);
    if (picked) keep(picked);
  };
  const browseButton = (keep: (path: string) => void) =>
    window.desktopBridge?.pickFolder ? (
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-tip={gt`Choose a folder`}
        onClick={() => void browse(keep)}
      >
        {gt({ context: "verb, opens a folder picker" })`Browse`}
      </Button>
    ) : null;

  return (
    <>
      <Group title={gt`New mod project`}>
        <Input
          size="sm"
          aria-label={gt`Mod name`}
          placeholder={gt`Mod name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex gap-2">
          <Input
            size="sm"
            dir="ltr"
            className="min-w-0 flex-1"
            aria-label={gt`Folder to create it in`}
            value={parentDir}
            onChange={(event) => setParent(event.target.value)}
          />
          {browseButton(setParent)}
        </div>
        <Button
          type="button"
          size="sm"
          data-tip={gt`Create the mod project`}
          disabled={busy || !name.trim()}
          onClick={() => void open(`${parentDir.replace(/[\\/]+$/, "")}/${modId(name)}`, true)}
        >
          <PlusIcon />
          {gt`Create the project`}
        </Button>
      </Group>
      <Group title={gt`Turn a folder into a mod`}>
        <div className="flex gap-2">
          <Input
            size="sm"
            dir="ltr"
            className="min-w-0 flex-1"
            aria-label={gt`Existing folder`}
            // oxlint-disable-next-line t3code/no-untranslated-copy -- a path
            placeholder="C:\video-higgsfield"
            value={existing}
            onChange={(event) => setExisting(event.target.value)}
          />
          {browseButton(setExisting)}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-tip={gt`Convert this folder`}
          disabled={busy || !existing.trim()}
          onClick={() => void open(existing, false)}
        >
          {gt`Convert to a mod`}
        </Button>
      </Group>
      {status ? (
        <p role="status" className="text-destructive-foreground text-xs">
          {status}
        </p>
      ) : null}
    </>
  );
}

type View = "installed" | "import" | "create";

export function ModWorkshop({ selected }: { readonly selected?: string | undefined }) {
  const gt = useGT();
  const mods = useMods();
  const folder = useModFolder();
  const [links] = useModProjects();
  const [view, setView] = useState<View>("installed");
  const [picked, setEditing] = useState<{ readonly mod: Mod | null } | null>(null);
  // The mod named by the tab opens in the editor until it is closed.
  const [closed, setClosed] = useState<string | undefined>(undefined);
  const named = selected === closed ? undefined : mods.find((entry) => entry.mod.id === selected);
  const editing = picked ?? (named ? { mod: named.mod } : null);
  const enabledIds = new Set(mods.flatMap((entry) => (entry.enabled ? [entry.mod.id] : [])));
  const views: ReadonlyArray<readonly [View, string]> = [
    ["installed", gt`Installed mods`],
    ["import", gt`Import a mod`],
    ["create", gt`Create a mod`],
  ];

  const save = (mod: Mod) => {
    if (!saveMod(mod, editing?.mod == null || enabledIds.has(mod.id))) return false;
    // A mod with a folder keeps it in step.
    const key = Object.keys(links).find((entry) => links[entry] === mod.id);
    const project = key ? projectOfKey(key) : null;
    if (project) void folder.write(project.environmentId, project.workspaceRoot, mod);
    return true;
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      <RelaunchBanner />
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label={gt`Mod Workshop`}
      >
        {views.map(([id, label]) => (
          <Button
            key={id}
            type="button"
            role="tab"
            size="sm"
            variant={view === id ? "secondary" : "ghost"}
            aria-selected={view === id}
            data-tip={label}
            onClick={() => setView(id)}
          >
            {label}
          </Button>
        ))}
        <RelaunchButton />
      </div>
      {editing ? (
        <ModEditor
          key={editing.mod?.id ?? ""}
          mod={editing.mod}
          takenIds={new Set(mods.map((entry) => entry.mod.id))}
          onSave={save}
          onClose={() => {
            setEditing(null);
            setClosed(selected);
          }}
        />
      ) : null}
      {view === "installed" ? (
        <>
          {mods.map((entry) => (
            <ModCard
              key={entry.mod.id}
              entry={entry}
              onEdit={() => setEditing({ mod: entry.mod })}
            />
          ))}
          {mods.length === 0 ? <Hint>{gt`No mod installed yet.`}</Hint> : null}
          {mods.some((entry) => entry.mod.id === "previd-amethyst") ? null : (
            <div className="rounded-lg border border-dashed p-3">
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- a mod's name */}
              <p className="font-medium">Previd Amethyst</p>
              <Hint>{gt`Place kept for this official mod. It is not available yet.`}</Hint>
            </div>
          )}
        </>
      ) : null}
      {view === "import" ? <ModImport mods={mods} /> : null}
      {view === "create" ? (
        <>
          <ModCreate />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start"
            data-tip={gt`Write a new mod`}
            onClick={() => setEditing({ mod: null })}
          >
            {gt`Or write a mod without a folder`}
          </Button>
        </>
      ) : null}
    </div>
  );
}

/** Beside "Connected software": opens the workshop in a tab. */
export function ModWorkshopEntry() {
  const gt = useGT();
  const navigate = useNavigate();
  const { setOpenMobile } = useSidebar();
  const label = gt`Mod Workshop`;
  return (
    <button
      type="button"
      data-studio-entry=""
      data-tip={label}
      data-feature="mods"
      onClick={() => {
        setOpenMobile(false);
        void navigate({ to: "/mods", search: {} });
      }}
    >
      <PuzzleIcon />
      <span>{label}</span>
    </button>
  );
}

/** One button for each running mod that has a panel. */
function ModsButtonModule() {
  // Listed again when a live test starts or stops.
  useTestedModIds();
  const [open, setOpen] = useState<string | null>(null);
  const panels = runningMods().filter((mod) => mod.panel);
  const panel = panels.find((mod) => mod.id === open)?.panel;
  return (
    <>
      {panels.map((mod) => (
        <Button
          key={mod.id}
          type="button"
          size="xs"
          variant="ghost"
          className="max-w-24"
          data-tip={mod.name}
          onClick={() => setOpen(mod.id)}
        >
          <span className="truncate">{mod.panel!.title}</span>
        </Button>
      ))}
      <Dialog open={panel !== undefined} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{panel?.title}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {panel ? (
              // Sandboxed with no permission: a mod's page runs no script and reaches nothing here.
              <iframe
                title={panel.title}
                sandbox=""
                className="h-[60dvh] w-full rounded-lg border-0 bg-card"
                srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:12px;font:14px system-ui;color:#ece9f5;background:#191722;white-space:pre-wrap}a{color:#a78bfa}</style>${panel.body}`}
              />
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export const ModsButton = studioModule("ModsButton", ModsButtonModule);
