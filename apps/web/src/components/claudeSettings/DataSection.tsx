import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { StudioImportPreview, StudioImportResult } from "@t3tools/contracts/studio";
import { useGT } from "gt-react";
import { useState } from "react";

import { usePrimaryEnvironmentId } from "../../state/environments";
import { primaryServerConfigAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Group, Hint } from "./fields";
import { collectClientData, mergeClientData } from "../claudeMods/backup";
import { RelaunchButton } from "../claudeMods/Relaunch";

/** The standard install's folder, beside this one's. */
function standardHome(ownPath: string | undefined): string {
  const match = ownPath === undefined ? null : /^(.*?)([\\/])\.t3[^\\/]*[\\/]/.exec(ownPath);
  return match ? `${match[1]}${match[2]}.t3` : "~/.t3";
}

interface Picked {
  readonly projects: ReadonlySet<string>;
  readonly threads: ReadonlySet<string>;
  readonly providers: ReadonlySet<string>;
}

/** Everything that is not already here and can be read. */
const everything = (preview: StudioImportPreview): Picked => ({
  projects: new Set(preview.projects.filter((p) => !p.present).map((p) => p.id)),
  threads: new Set(preview.threads.filter((t) => !t.present && !t.running).map((t) => t.id)),
  providers: new Set(preview.providers.filter((p) => !p.present).map((p) => p.id)),
});

function Check(props: {
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly label: string;
  readonly note?: string | undefined;
  readonly onChange: () => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        className="shrink-0 accent-primary"
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onChange}
      />
      <span className="min-w-0 flex-1 break-words">{props.label}</span>
      {props.note ? (
        <span className="shrink-0 text-muted-foreground text-xs">{props.note}</span>
      ) : null}
    </label>
  );
}

export function DataSection() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const config = useAtomValue(primaryServerConfigAtom);
  const loadPreview = useAtomCommand(serverEnvironment.previewStudioImport, {
    reportFailure: false,
  });
  const runImport = useAtomCommand(serverEnvironment.runStudioImport, { reportFailure: false });
  const writeBackup = useAtomCommand(serverEnvironment.studioBackup, { reportFailure: false });
  const [backupPath, setBackupPath] = useState<string | null>(null);
  const [merged, setMerged] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [preview, setPreview] = useState<StudioImportPreview | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [result, setResult] = useState<StudioImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sourceDir = typed ?? standardHome(config?.keybindingsConfigPath);

  const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

  const open = async (folder: string) => {
    if (environmentId === null || folder.trim() === "") return;
    setBusy(true);
    setError(null);
    setResult(null);
    const response = await loadPreview({ environmentId, input: { sourceDir: folder.trim() } });
    setBusy(false);
    if (response._tag === "Failure") {
      setPreview(null);
      setError(message(squashAtomCommandFailure(response)));
      return;
    }
    setPreview(response.value);
    setPicked(everything(response.value));
  };

  const browse = async () => {
    const folder = await window.desktopBridge?.pickFolder().catch(() => null);
    if (folder) {
      setTyped(folder);
      setPreview(null);
    }
  };

  const backUp = async () => {
    if (environmentId === null) return;
    setBusy(true);
    setError(null);
    setBackupPath(null);
    const response = await writeBackup({
      environmentId,
      input: { values: collectClientData(window.localStorage) },
    });
    setBusy(false);
    if (response._tag === "Failure") {
      setError(message(squashAtomCommandFailure(response)));
      return;
    }
    setBackupPath(response.value.path);
  };

  const importPicked = async () => {
    if (environmentId === null || !preview || !picked) return;
    setBusy(true);
    setError(null);
    setResult(null);
    const response = await runImport({
      environmentId,
      input: {
        sourceDir: preview.sourceDir,
        projectIds: [...picked.projects],
        threadIds: [...picked.threads],
        providerIds: [...picked.providers],
      },
    });
    setBusy(false);
    if (response._tag === "Failure") {
      setError(message(squashAtomCommandFailure(response)));
      return;
    }
    if (preview.clientData !== null) {
      setMerged(mergeClientData(preview.clientData, window.localStorage) > 0);
    }
    await open(preview.sourceDir);
    setResult(response.value);
  };

  const toggle = (kind: keyof Picked, id: string) =>
    setPicked((current) => {
      if (!current) return current;
      const next = new Set(current[kind]);
      if (!next.delete(id)) next.add(id);
      return { ...current, [kind]: next };
    });

  const nothing =
    !picked ||
    (picked.projects.size + picked.threads.size + picked.providers.size === 0 &&
      preview?.clientData == null);
  const alreadyHere = gt`Already here`;

  return (
    <>
      <Group title={gt`Full backup`}>
        <Hint>
          {gt`One file with the settings, discussions, projects, calibrations, sounds and mods. It holds your conversations: keep it private. API keys and sign-ins are not included.`}
        </Hint>
        <Button
          type="button"
          size="sm"
          data-tip={gt`Save everything`}
          data-feature="backup"
          disabled={busy}
          onClick={() => void backUp()}
        >
          {gt`Export a full backup (.amethystbackup)`}
        </Button>
        {backupPath ? (
          <p role="status" dir="ltr" className="select-all break-all text-xs">
            {backupPath}
          </p>
        ) : null}
      </Group>
      <Group title={gt`Import from an older Studio Amethyst or T3 Code`}>
        <Hint>
          {gt`Merge mode: nothing already in the Studio is replaced, and the source folder is only read.`}{" "}
          {gt`Give a data folder or a .amethystbackup file. A folder brings settings and mods only if version 1.0 or later of the Studio wrote it.`}
        </Hint>
        {window.desktopBridge ? (
          <label className="flex flex-col gap-1 text-muted-foreground text-xs">
            {gt`Choose a .amethystbackup file`}
            <input
              type="file"
              data-tip={gt`Import a backup`}
              accept=".amethystbackup"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file || !window.desktopBridge) return;
                const path = window.desktopBridge.getPathForFile(file);
                setTyped(path);
                void open(path);
              }}
            />
          </label>
        ) : null}
        <div className="flex gap-2">
          <Input
            size="sm"
            dir="ltr"
            className="min-w-0 flex-1"
            aria-label={gt`Source folder`}
            value={sourceDir}
            onChange={(event) => {
              setTyped(event.target.value);
              setPreview(null);
            }}
          />
          {window.desktopBridge?.pickFolder ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-tip={gt`Choose a folder`}
              onClick={() => void browse()}
            >
              {gt({ context: "verb, opens a folder picker" })`Browse`}
            </Button>
          ) : null}
        </div>
        <Button
          type="button"
          size="sm"
          data-tip={gt`Preview the import`}
          disabled={busy}
          onClick={() => void open(sourceDir)}
        >
          {gt`Look for what can be imported`}
        </Button>
        {busy ? <Hint>{gt`Working…`}</Hint> : null}
        {error ? <p className="text-destructive-foreground text-xs">{error}</p> : null}
        {result ? (
          <p role="status" className="rounded-md border border-primary/50 p-2">
            {gt`Imported: ${{ projects: result.projects }} projects, ${{ threads: result.threads }} discussions, ${{ messages: result.messages }} messages, ${{ providers: result.providers }} accounts. Left unchanged: ${{ skipped: result.skipped }}.`}
            {result.failed.length > 0
              ? ` ${gt`Failed: ${{ names: result.failed.join(", ") }}`}`
              : ""}
          </p>
        ) : null}
        {merged ? (
          <>
            <Hint>{gt`Settings and mods were added. Relaunch to apply them.`}</Hint>
            <RelaunchButton />
          </>
        ) : null}
      </Group>
      {preview && picked ? (
        <>
          <Group title={gt`Projects`}>
            {preview.projects.map((project) => (
              <Check
                key={project.id}
                label={`${project.title} (${project.workspaceRoot})`}
                checked={picked.projects.has(project.id)}
                disabled={project.present}
                note={project.present ? alreadyHere : undefined}
                onChange={() => toggle("projects", project.id)}
              />
            ))}
          </Group>
          <Group title={gt`Discussions`}>
            {preview.threads.length === 0 ? <Hint>{gt`None`}</Hint> : null}
            {preview.threads.map((thread) => (
              <Check
                key={thread.id}
                label={thread.title}
                checked={picked.threads.has(thread.id)}
                disabled={thread.present || thread.running}
                note={
                  thread.present
                    ? alreadyHere
                    : thread.running
                      ? gt`Still answering`
                      : preview.projects.find((p) => p.id === thread.projectId)?.title
                }
                onChange={() => toggle("threads", thread.id)}
              />
            ))}
            <Hint>{gt`A discussion brings its subagents and its project with it.`}</Hint>
          </Group>
          <Group title={gt`Accounts & providers`}>
            {preview.providers.length === 0 ? <Hint>{gt`None`}</Hint> : null}
            {preview.providers.map((provider) => (
              <Check
                key={provider.id}
                label={provider.label}
                checked={picked.providers.has(provider.id)}
                disabled={provider.present}
                note={provider.present ? alreadyHere : provider.driver}
                onChange={() => toggle("providers", provider.id)}
              />
            ))}
            <Hint>
              {gt`Claude and Codex sign-ins are shared with this computer already. An account may ask you to sign in again.`}
            </Hint>
          </Group>
          <Button
            type="button"
            size="sm"
            disabled={busy || nothing}
            data-tip={gt`Merge the selection`}
            onClick={() => void importPicked()}
          >
            {gt`Import the selection`}
          </Button>
        </>
      ) : null}
    </>
  );
}
