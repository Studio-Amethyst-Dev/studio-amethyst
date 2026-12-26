import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { DESKTOP_APP_ACTIVATION_PROTOCOL_VERSION } from "@t3tools/contracts/desktopAppActivation";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { FolderOpenIcon } from "lucide-react";
import { type DragEvent, useState } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useOpenLocalWorkspace } from "../../hooks/useOpenLocalWorkspace";
import { useScratchProject } from "../../hooks/useScratchProject";
import { moveDraftToProject } from "../../lib/moveDraftToProject";
import { readNewThreadProject } from "../../lib/newThreadProject";
import { randomUUID } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { localEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { resolveLocalFilePath } from "../chat/folderDrop";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";

type Project = ReturnType<typeof useProjects>[number];

function Segmented<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly options: ReadonlyArray<{ readonly value: T; readonly label: string }>;
  readonly onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className="flex gap-0.5 rounded-lg border bg-card p-0.5"
    >
      {props.options.map((option) => (
        <Button
          key={option.value}
          type="button"
          size="xs"
          variant={option.value === props.value ? "secondary" : "ghost"}
          aria-pressed={option.value === props.value}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

/** Where a new thread goes: a plain discussion, or a project here or on another machine. */
function CreationTargetBarModule(props: {
  readonly draftId: DraftId;
  readonly activeProjectRef: ScopedProjectRef | null;
}) {
  const gt = useGT();
  const projects = useProjects();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const localEnvironmentId = useAtomValue(localEnvironmentIdAtom);
  const { scratchEnvironmentId, scratchWorkspaceRootFor, openScratchProject } = useScratchProject();
  const openProjectDraft = useNewThreadHandler();
  const localWorkspace = useOpenLocalWorkspace();
  const [path, setPath] = useState("");
  const [isOver, setIsOver] = useState(false);
  // Kept while no project of the asked kind exists, so the fields for adding one stay on screen.
  const [wanted, setWanted] = useState<{ mode: "project"; place: "local" | "cloud" } | null>(null);

  const isScratch = (project: Project) =>
    isScratchProject(project, scratchWorkspaceRootFor(project.environmentId));
  const active =
    projects.find(
      (project) =>
        project.environmentId === props.activeProjectRef?.environmentId &&
        project.id === props.activeProjectRef.projectId,
    ) ?? null;
  const activePlace =
    (active?.environmentId ?? primaryEnvironmentId) === primaryEnvironmentId ? "local" : "cloud";
  const mode = wanted?.mode ?? (active && isScratch(active) ? "discussion" : "project");
  const place = wanted?.place ?? activePlace;

  const selectProject = (project: Project) => {
    if (moveDraftToProject(props.draftId, project)) return;
    const group = useComposerDraftStore.getState().getDraftSession(props.draftId)?.group;
    const ref = scopeProjectRef(project.environmentId, project.id);
    void (group ? openProjectDraft(ref, { group }) : openProjectDraft(ref));
  };

  const showProjectAt = (nextPlace: "local" | "cloud") => {
    const match = projects.find(
      (project) =>
        !isScratch(project) &&
        project.archivedAt == null &&
        (project.environmentId === primaryEnvironmentId ? "local" : "cloud") === nextPlace,
    );
    if (!match) {
      setWanted({ mode: "project", place: nextPlace });
      return;
    }
    setWanted(null);
    selectProject(readNewThreadProject(match));
  };

  const showDiscussion = async () => {
    setWanted(null);
    const environmentId = scratchEnvironmentId(props.activeProjectRef?.environmentId ?? null);
    if (environmentId === null) {
      toastManager.add({ type: "error", title: gt`Discussions are unavailable on this machine` });
      return;
    }
    const project = await openScratchProject(environmentId);
    if (project) selectProject(project);
  };

  const openFolder = async (folder: string) => {
    const workspaceRoot = folder.trim();
    if (workspaceRoot === "" || localEnvironmentId === null) return;
    const platform = navigator.platform.startsWith("Win")
      ? "win32"
      : navigator.platform.startsWith("Mac")
        ? "darwin"
        : "linux";
    const response = await localWorkspace.open({
      version: DESKTOP_APP_ACTIVATION_PROTOCOL_VERSION,
      requestId: randomUUID(),
      type: "open-workspace",
      workspaceRoot,
      platform,
    });
    if (response.ok) {
      setPath("");
      setWanted(null);
      return;
    }
    toastManager.add({
      type: "error",
      title: gt`Could not open this folder`,
      description: response.message,
    });
  };

  // Only the desktop app can name a folder on disk; a browser falls back to the server's browser.
  const browse = async () => {
    const pickFolder = window.desktopBridge?.pickFolder;
    if (!pickFolder) {
      openCommandPalette({ open: "add-project", draftId: props.draftId });
      return;
    }
    const picked = await pickFolder().catch(() => null);
    if (picked !== null) await openFolder(picked);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setIsOver(false);
    const file = event.dataTransfer.files[0];
    const dropped = file ? resolveLocalFilePath(file, window.desktopBridge?.getPathForFile) : null;
    if (dropped === null) {
      toastManager.add({
        type: "warning",
        title: gt`Drop a folder in the desktop app, or type its path`,
      });
      return;
    }
    void openFolder(dropped);
  };

  return (
    <div
      data-feature="creation"
      className="pointer-events-auto mb-4 flex w-full flex-col items-end gap-2"
    >
      <div className="flex flex-wrap justify-end gap-2">
        <Segmented
          label={gt`Thread type`}
          value={mode}
          options={[
            { value: "discussion", label: gt({ context: "noun, a chat" })`Discussion` },
            { value: "project", label: gt({ context: "noun" })`Project` },
          ]}
          onChange={(next) =>
            next === "discussion" ? void showDiscussion() : showProjectAt("local")
          }
        />
        {mode === "project" ? (
          <Segmented
            label={gt`Project location`}
            value={place}
            options={[
              { value: "local", label: gt({ context: "noun, this computer" })`Local` },
              { value: "cloud", label: gt`Cloud` },
            ]}
            onChange={showProjectAt}
          />
        ) : null}
      </div>
      {mode === "project" && place === "local" ? (
        <form
          className={`flex w-full gap-1.5 rounded-lg border border-dashed p-1.5 ${isOver ? "border-primary bg-accent" : "bg-card"}`}
          onSubmit={(event) => {
            event.preventDefault();
            void openFolder(path);
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.stopPropagation();
            setIsOver(true);
          }}
          onDragLeave={() => setIsOver(false)}
          onDrop={onDrop}
        >
          <Input
            size="sm"
            dir="ltr"
            value={path}
            aria-label={gt`Folder path`}
            placeholder={gt`Folder path, or drop a folder here`}
            onChange={(event) => setPath(event.target.value)}
          />
          <Button type="button" size="sm" variant="outline" onClick={() => void browse()}>
            <FolderOpenIcon />
            {gt({ context: "verb, opens a folder picker" })`Browse`}
          </Button>
        </form>
      ) : null}
      {mode === "project" && place === "cloud" && activePlace !== "cloud" ? (
        <p className="rounded-lg border bg-card px-2 py-1.5 text-muted-foreground text-xs">
          {gt`No project on another machine yet. Connect one in Settings.`}
        </p>
      ) : null}
    </div>
  );
}

export const CreationTargetBar = studioModule("CreationTargetBar", CreationTargetBarModule);
