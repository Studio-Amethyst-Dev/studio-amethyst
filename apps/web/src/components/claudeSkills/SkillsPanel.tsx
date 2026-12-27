import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { LibrarySkill } from "@t3tools/contracts/skills";
import { useLocation } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { FolderOpenIcon, LinkIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { readLocalApi } from "../../localApi";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { shellEnvironment } from "../../state/shell";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { isThreadRoutePathname } from "../../threadRoutes";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { DiskSkills, useDiskSkills } from "./DiskSkills";
import { SkillInstaller } from "./SkillInstaller";
import { readSkillImport, type SkillDraft, skillName } from "./importSkill";
import { useSkillLibrary } from "./useSkillLibrary";

interface Editing extends SkillDraft {
  /** The saved skill being changed; its name is its folder and stays. */
  readonly saved: LibrarySkill | null;
  readonly projectId: ProjectId | undefined;
}

const BLANK: Editing = {
  saved: null,
  projectId: undefined,
  name: "",
  description: "",
  instructions: "",
  files: [],
};

/** The project of the thread or draft on screen. */
function useActiveProjectId() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const threads = useQuietThreadShells();
  const draftProject = useComposerDraftStore((store) =>
    pathname.startsWith("/draft/")
      ? store.draftThreadsByThreadKey[pathname.slice("/draft/".length)]?.projectId
      : undefined,
  );
  return (
    threads.find((thread) =>
      isThreadRoutePathname(pathname, {
        environmentId: thread.environmentId,
        threadId: thread.id,
      }),
    )?.projectId ?? draftProject
  );
}

function SkillsPanelModule() {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const projects = useProjects();
  const activeProjectId = useActiveProjectId();
  const library = useSkillLibrary(environmentId);
  const saveSkill = useAtomCommand(serverEnvironment.saveSkill, { reportFailure: false });
  const removeSkill = useAtomCommand(serverEnvironment.removeSkill, { reportFailure: false });
  const [editing, setEditing] = useState<Editing | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const disk = useDiskSkills(environmentId);
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, "open skills folder");
  const [installing, setInstalling] = useState(false);
  // The desktop app opens the folder itself, creating it first when it is missing.
  const openInFileManager = window.desktopBridge?.openSkillsFolder;

  const failed = (title: string) => toastManager.add({ type: "error", title });
  const projectName = (projectId: ProjectId) =>
    projects.find((project) => project.environmentId === environmentId && project.id === projectId)
      ?.title ?? gt({ context: "noun" })`Project`;

  const save = async (skill: LibrarySkill, files: SkillDraft["files"]) => {
    if (environmentId === null) return false;
    const result = await saveSkill({
      environmentId,
      input: { ...skill, ...(files.length > 0 ? { files } : {}) },
    });
    if (result._tag === "Failure") {
      failed(gt`Could not save the skill.`);
      return false;
    }
    library.refresh();
    return true;
  };

  const remove = async (skill: LibrarySkill) => {
    if (environmentId === null) return;
    const confirmed = await readLocalApi()?.dialogs.confirm(
      gt`Delete the skill ${{ name: skill.name }}?`,
    );
    if (!confirmed) return;
    const result = await removeSkill({ environmentId, input: { name: skill.name } });
    if (result._tag === "Failure") failed(gt`Could not delete the skill.`);
    else library.refresh();
  };

  const importFiles = async (list: FileList | null) => {
    const draft = list ? await readSkillImport(Array.from(list)) : null;
    if (draft === null) {
      failed(gt`Pick a .md file, or a folder with a SKILL.md, under 2 MB.`);
      return;
    }
    setEditing({ ...BLANK, ...draft });
  };

  const submit = async (form: Editing) => {
    const name = form.saved?.name ?? skillName(form.name);
    if (name === "") {
      failed(gt`Give the skill a title with letters or numbers.`);
      return;
    }
    if (!form.saved && library.skills.some((skill) => skill.name === name)) {
      failed(gt`A skill with this name already exists.`);
      return;
    }
    const saved = await save(
      {
        name,
        description: form.description.trim(),
        instructions: form.instructions.trim(),
        enabled: form.saved?.enabled ?? true,
        ...(form.projectId === undefined ? {} : { projectId: form.projectId }),
      },
      form.files,
    );
    if (saved) setEditing(null);
  };

  const scopeProject = editing?.projectId ?? activeProjectId;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-tip={gt`Create or import a skill`}
        onClick={() => setEditing(BLANK)}
      >
        <PlusIcon />
        {gt`New skill`}
      </Button>
      <Button
        type="button"
        size="sm"
        data-tip={gt`Install from a link`}
        onClick={() => setInstalling(true)}
      >
        <LinkIcon />
        {gt`Easy install (link)`}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        data-tip={gt`Open the skills folder`}
        disabled={!openInFileManager && (environmentId === null || disk.root === null)}
        onClick={() => {
          if (openInFileManager) {
            void openInFileManager().then((opened) => {
              if (!opened) failed(gt`Could not open the skills folder.`);
            });
          } else if (environmentId !== null && disk.root !== null) {
            void openInEditor({
              environmentId,
              input: { cwd: disk.root, editor: "file-manager" },
            });
          }
        }}
      >
        <FolderOpenIcon />
        {gt`Open the skills folder`}
      </Button>
      {installing && environmentId !== null ? (
        <SkillInstaller
          environmentId={environmentId}
          existing={library.skills}
          onInstalled={() => {
            library.refresh();
            disk.refresh();
          }}
          onClose={() => setInstalling(false)}
        />
      ) : null}
      <input
        ref={fileInput}
        type="file"
        accept=".md"
        hidden
        onChange={(event) => {
          void importFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={(node) => {
          folderInput.current = node;
          node?.setAttribute("webkitdirectory", "");
        }}
        type="file"
        hidden
        onChange={(event) => {
          void importFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {library.error ? (
        <p className="text-destructive-foreground text-xs">{library.error}</p>
      ) : null}
      {library.skills.length === 0 && disk.skills.length === 0 ? (
        <p className="text-muted-foreground text-xs">{gt`0 skills connected`}</p>
      ) : null}
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2">
        {library.skills.map((skill) => (
          <li
            key={skill.name}
            className="flex flex-col gap-1.5 rounded-lg border border-primary/35 bg-card p-2.5"
          >
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium text-sm">/{skill.name}</span>
              <Switch
                checked={skill.enabled}
                aria-label={gt`Enable ${{ name: skill.name }}`}
                onCheckedChange={(enabled) => void save({ ...skill, enabled }, [])}
              />
            </div>
            <p className="line-clamp-2 text-muted-foreground text-xs">{skill.description}</p>
            <div className="flex items-center gap-1">
              <Badge variant="outline" size="sm">
                {skill.projectId === undefined ? gt`Global` : projectName(skill.projectId)}
              </Badge>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                className="ms-auto"
                data-tip={gt`Edit`}
                aria-label={gt`Edit ${{ name: skill.name }}`}
                onClick={() =>
                  setEditing({
                    saved: skill,
                    projectId: skill.projectId,
                    name: skill.name,
                    description: skill.description,
                    instructions: skill.instructions,
                    files: [],
                  })
                }
              >
                <PencilIcon />
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                data-tip={gt`Delete`}
                aria-label={gt`Delete ${{ name: skill.name }}`}
                onClick={() => void remove(skill)}
              >
                <Trash2Icon />
              </Button>
            </div>
          </li>
        ))}
        <DiskSkills environmentId={environmentId} disk={disk} />
      </ul>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.saved ? gt`Edit skill` : gt`New skill`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            {editing ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit(editing);
                }}
              >
                {editing.saved === null ? (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      data-tip={gt`Start with an empty skill`}
                      onClick={() => setEditing(BLANK)}
                    >
                      <PlusIcon />
                      {gt`Create from scratch`}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      data-tip={gt`Fill the form from a Markdown file`}
                      onClick={() => fileInput.current?.click()}
                    >
                      {gt`Import a .md file`}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      data-tip={gt`Pick a folder that holds a SKILL.md`}
                      onClick={() => folderInput.current?.click()}
                    >
                      {gt`Import a whole skill folder`}
                    </Button>
                  </div>
                ) : null}
                <Input
                  aria-label={gt`Title`}
                  placeholder={gt`Title`}
                  value={editing.name}
                  disabled={editing.saved !== null}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                />
                <Input
                  aria-label={gt`Description`}
                  placeholder={gt`Description`}
                  value={editing.description}
                  onChange={(event) => setEditing({ ...editing, description: event.target.value })}
                />
                <Textarea
                  aria-label={gt`Instructions in Markdown`}
                  placeholder={gt`Instructions in Markdown`}
                  rows={14}
                  value={editing.instructions}
                  onChange={(event) => setEditing({ ...editing, instructions: event.target.value })}
                />
                {editing.files.length > 0 ? (
                  <p className="text-muted-foreground text-xs">
                    {gt`Other files imported with it: ${{ count: editing.files.length }}`}
                  </p>
                ) : null}
                <div role="group" aria-label={gt`Scope`} className="flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="xs"
                    variant={editing.projectId === undefined ? "secondary" : "ghost"}
                    aria-pressed={editing.projectId === undefined}
                    onClick={() => setEditing({ ...editing, projectId: undefined })}
                  >
                    {gt`Global`}
                  </Button>
                  {scopeProject ? (
                    <Button
                      type="button"
                      size="xs"
                      variant={editing.projectId === undefined ? "ghost" : "secondary"}
                      aria-pressed={editing.projectId !== undefined}
                      onClick={() => setEditing({ ...editing, projectId: scopeProject })}
                    >
                      {projectName(scopeProject)}
                    </Button>
                  ) : null}
                </div>
                <Button type="submit" size="sm" className="self-end">
                  {gt`Save`}
                </Button>
              </form>
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

export const SkillsPanel = studioModule("SkillsPanel", SkillsPanelModule);
