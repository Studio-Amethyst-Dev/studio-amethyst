import { useGT } from "gt-react";
import { DownloadIcon, PencilIcon, PlusIcon, PuzzleIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { readLocalApi } from "../../localApi";
import { downloadText } from "../claudeProject/documents";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { DataSection } from "../claudeSettings/DataSection";
import { Group, Hint } from "../claudeSettings/fields";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { ModEditor } from "./ModEditor";
import {
  githubRawUrl,
  type InstalledMod,
  MAX_MOD_BYTES,
  type Mod,
  MOD_EXTENSION,
  modFile,
  parseModFile,
  removeMod,
  runningMods,
  saveMod,
  useMods,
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
        data-tip={gt`Delete this mod`}
        <Button type="button" size="xs" variant="ghost" onClick={() => void remove()}>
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
      <label className="flex flex-col gap-1 text-muted-foreground text-xs">
        {gt`From a file`}
        <input
          type="file"
          data-tip={gt`Install from file`}
          accept={`${MOD_EXTENSION},.json`}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size > MAX_MOD_BYTES) return setStatus(problemText("tooLarge"));
            void file.text().then(install);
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

export function ModWorkshop() {
  const gt = useGT();
  const mods = useMods();
  const [editing, setEditing] = useState<{ readonly mod: Mod | null } | null>(null);
  const enabledIds = new Set(mods.flatMap((entry) => (entry.enabled ? [entry.mod.id] : [])));

  return (
    <div data-feature="mod-workshop" className="flex flex-col gap-3 text-sm">
      <RelaunchBanner />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          data-tip={gt`Write a new mod`}
          onClick={() => setEditing({ mod: null })}
        >
          <PlusIcon />
          {gt`Create a mod`}
        </Button>
        <RelaunchButton />
      </div>
      {editing ? (
        <ModEditor
          key={editing.mod?.id ?? ""}
          mod={editing.mod}
          takenIds={new Set(mods.map((entry) => entry.mod.id))}
          onSave={(mod) => saveMod(mod, editing.mod === null || enabledIds.has(mod.id))}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {mods.map((entry) => (
        <ModCard key={entry.mod.id} entry={entry} onEdit={() => setEditing({ mod: entry.mod })} />
      ))}
      {mods.length === 0 ? <Hint>{gt`No mod installed yet.`}</Hint> : null}
      {mods.some((entry) => entry.mod.id === "previd-amethyst") ? null : (
        <div className="rounded-lg border border-dashed p-3">
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- a mod's name */}
          <p className="font-medium">Previd Amethyst</p>
          <Hint>{gt`Place kept for this official mod. It is not available yet.`}</Hint>
        </div>
      )}
      <ModImport mods={mods} />
      <DataSection />
    </div>
  );
}

/** The workshop's button, and one button for each running mod that has a panel. */
function ModsButtonModule() {
  const gt = useGT();
  const [open, setOpen] = useState<"workshop" | string | null>(null);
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
      <Button
        type="button"
        size="icon-xs"
        variant="secondary"
        data-tip={gt`Mod Workshop`}
        aria-label={gt`Mod Workshop`}
        data-feature="mods"
        onClick={() => setOpen("workshop")}
      >
        <PuzzleIcon />
      </Button>
      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{panel?.title ?? gt`Mod Workshop`}</DialogTitle>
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
            ) : open === "workshop" ? (
              <ModWorkshop />
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export const ModsButton = studioModule("ModsButton", ModsButtonModule);
