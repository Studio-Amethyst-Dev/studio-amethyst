import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import {
  DndContext,
  type CollisionDetection,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useLocation, useParams, useRouter } from "@tanstack/react-router";
import {
  ChevronRightIcon,
  FolderIcon,
  GripVerticalIcon,
  MessageSquareIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
} from "lucide-react";
import { Fragment, type MouseEvent, useEffect, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react";
import { useShallow } from "zustand/react/shallow";

import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useScratchProject } from "../../hooks/useScratchProject";
import { setUiLanguage, useUiLanguage } from "../../i18n/localeSwitch";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { useTrash, useTrashedKeys } from "../../trashStore";
import { TrashButton } from "../claudeTrash/TrashButton";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams, isThreadRoutePathname } from "../../threadRoutes";
import { FeedbackIconRow } from "../claudeFeedback/FeedbackButtons";
import { SoundToggle } from "../claudeNotice/CompletionNotices";
import { SkillsPanel } from "../claudeSkills/SkillsPanel";
import { SoftwareEntry } from "../claudeSoftware/SoftwareDialog";
import { ModActions } from "../claudeMods/ModActions";
import { useModProjects } from "../claudeMods/modProjects";
import { ModsButton, ModWorkshopEntry } from "../claudeMods/ModWorkshop";
import { StudioSettingsButton } from "../claudeSettings/StudioSettingsDialog";
import { TrashItems } from "../claudeTrash/TrashFolder";
import { useStudioSettings } from "../claudeSettings/studioSettings";
import { QuotaCard } from "../claudeUsage/QuotaCard";
import { Button } from "../ui/button";
import { useSidebar } from "../ui/sidebar";
import { claudeSidebarLabels } from "./labels";
import {
  type SidebarEntryKind,
  type SidebarLayoutState,
  type SidebarSectionId,
  MAX_RECENT_ENTRIES,
  UNNAMED_ENTRY_TITLE,
  moveItem,
  readSidebarLayout,
  resolveDisplayName,
  subscribeSidebarLayout,
  updateSidebarLayout,
} from "./state";
import { selectListedDraftKeys } from "./drafts";

interface SidebarEntry {
  readonly key: string;
  readonly kind: SidebarEntryKind;
  readonly section: "projects" | "threads";
  readonly title: string;
  readonly timestamp: string;
  readonly serverPinned: boolean;
  readonly projectRef?: ScopedProjectRef;
  readonly threadRef?: ScopedThreadRef;
  readonly draftId?: DraftId;
  /** Set on a discussion: the project it belongs to. */
  readonly parentKey?: string;
}

/** Discussions shown under a project before "+N" reveals the rest. */
const PROJECT_PREVIEW = 5;

/** The row being renamed or asked about: an entry may show in several sections. */
interface RowRef {
  readonly key: string;
  readonly section: SidebarSectionId;
}

interface ContextMenuState extends RowRef {
  readonly x: number;
  readonly y: number;
}

function projectEntryKey(environmentId: EnvironmentId, projectId: ProjectId): string {
  return `project:${environmentId}:${projectId}`;
}

function threadEntryKey(environmentId: EnvironmentId, threadId: ThreadId): string {
  return `thread:${environmentId}:${threadId}`;
}

function draftEntryKey(draftId: DraftId): string {
  return `draft:${draftId}`;
}

function parseEntryKey(
  key: string,
):
  | { readonly kind: "project"; readonly environmentId: EnvironmentId; readonly id: ProjectId }
  | { readonly kind: "thread"; readonly environmentId: EnvironmentId; readonly id: ThreadId }
  | { readonly kind: "draft"; readonly draftId: DraftId }
  | null {
  if (key.startsWith("project:")) {
    const [environmentId, projectId] = key.slice("project:".length).split(":");
    if (environmentId && projectId) {
      return {
        kind: "project",
        environmentId: EnvironmentId.make(environmentId),
        id: ProjectId.make(projectId),
      };
    }
  }
  if (key.startsWith("thread:")) {
    const [environmentId, threadId] = key.slice("thread:".length).split(":");
    if (environmentId && threadId) {
      return {
        kind: "thread",
        environmentId: EnvironmentId.make(environmentId),
        id: ThreadId.make(threadId),
      };
    }
  }
  if (key.startsWith("draft:")) {
    const draftId = key.slice("draft:".length);
    if (draftId) return { kind: "draft", draftId: DraftId.make(draftId) };
  }
  return null;
}

function orderedEntries<T extends { readonly key: string; readonly timestamp: string }>(
  entries: readonly T[],
  savedOrder: readonly string[],
): readonly T[] {
  const rank = new Map(savedOrder.map((key, index) => [key, index]));
  const known: T[] = [];
  const unknown: T[] = [];
  for (const entry of entries) {
    if (rank.has(entry.key)) known.push(entry);
    else unknown.push(entry);
  }
  known.sort((left, right) => rank.get(left.key)! - rank.get(right.key)!);
  unknown.sort((left, right) => right.timestamp.localeCompare(left.timestamp));
  return [...known, ...unknown];
}

function pinnedKeysFor(
  layout: SidebarLayoutState,
  section: "projects" | "threads",
): readonly string[] {
  return section === "projects" ? layout.pinnedProjects : layout.pinnedThreads;
}

function useLayout(): SidebarLayoutState {
  return useSyncExternalStore(subscribeSidebarLayout, readSidebarLayout, readSidebarLayout);
}

function ClaudeSidebarModule() {
  const language = useUiLanguage();
  const gt = useGT();
  const [view, setView] = useState<"threads" | "skills">("threads");
  const labels = claudeSidebarLabels(language);
  const layout = useLayout();
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const router = useRouter();
  const pathname = useLocation({ select: (location) => location.pathname });
  const routeProjectKey = useParams({
    strict: false,
    select: (params) => {
      const { environmentId, projectId } = params as Record<string, string | undefined>;
      return environmentId && projectId ? `${environmentId}:${projectId}` : undefined;
    },
  });
  const { setOpenMobile } = useSidebar();
  const { defaultProjectRef, handleNewThread } = useHandleNewThread();
  const updateProject = useOrchestrationCommand(projectEnvironment.update, {
    reportFailure: false,
  });
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const pinThreadCommand = useOrchestrationCommand(threadEnvironment.pin, {
    reportFailure: false,
  });
  const unpinThreadCommand = useOrchestrationCommand(threadEnvironment.unpin, {
    reportFailure: false,
  });

  const draftSessions = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const draftKeys = useComposerDraftStore(useShallow(selectListedDraftKeys));
  const drafts = draftKeys
    .map((key) => ({ id: DraftId.make(key), createdAt: draftSessions[key]?.createdAt ?? "" }))
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
  const trashed = useTrashedKeys();
  const { scratchEnvironmentId, scratchWorkspaceRootFor, startScratchThread } = useScratchProject();
  const outsideEnvironmentId = scratchEnvironmentId(usePrimaryEnvironmentId());

  const entries: readonly SidebarEntry[] = (() => {
    const result: SidebarEntry[] = [];
    for (const project of projects) {
      if (project.archivedAt != null) continue;
      // The hidden project behind discussions outside any project has no row of its own.
      if (isScratchProject(project, scratchWorkspaceRootFor(project.environmentId))) continue;
      const key = projectEntryKey(project.environmentId, project.id);
      result.push({
        key,
        kind: "project",
        section: "projects",
        title: resolveDisplayName(key, project.title, layout),
        timestamp: project.updatedAt,
        serverPinned: project.pinnedAt != null,
        projectRef: scopeProjectRef(project.environmentId, project.id),
      });
    }
    for (const thread of threads) {
      if (thread.archivedAt != null) continue;
      if (thread.lineage.sideChat === true) continue;
      if (thread.lineage.relationshipToParent === "subagent") continue;
      const key = threadEntryKey(thread.environmentId, thread.id);
      result.push({
        key,
        kind: "thread",
        section: "threads",
        title: resolveDisplayName(key, thread.title, layout),
        timestamp: thread.updatedAt,
        serverPinned: thread.pinnedAt != null,
        threadRef: scopeThreadRef(thread.environmentId, thread.id),
        parentKey: projectEntryKey(thread.environmentId, thread.projectId),
      });
    }
    for (const draft of drafts) {
      const key = draftEntryKey(draft.id);
      const session = draftSessions[draft.id];
      const parentKey = session
        ? projectEntryKey(session.environmentId, session.projectId)
        : undefined;
      if (trashed.has(key) || (parentKey !== undefined && trashed.has(parentKey))) continue;
      result.push({
        key,
        kind: "draft",
        section: "threads",
        title: resolveDisplayName(key, UNNAMED_ENTRY_TITLE, layout),
        timestamp: draft.createdAt,
        serverPinned: false,
        draftId: draft.id,
        ...(parentKey === undefined ? {} : { parentKey }),
      });
    }
    return result;
  })();

  const entryByKey = new Map(entries.map((entry) => [entry.key, entry]));
  const activeKey = (() => {
    for (const entry of entries) {
      if (entry.threadRef && isThreadRoutePathname(pathname, entry.threadRef)) return entry.key;
    }
    if (pathname.startsWith("/draft/")) {
      const draftKey = draftEntryKey(
        DraftId.make(decodeURIComponent(pathname.slice("/draft/".length))),
      );
      if (entryByKey.has(draftKey)) return draftKey;
    }
    if (routeProjectKey) {
      const projectKey = `project:${routeProjectKey}`;
      if (entryByKey.has(projectKey)) return projectKey;
    }
    return null;
  })();

  // Persists recents to localStorage so they survive reloads.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- recents are external persisted state, not component state
  useEffect(() => {
    if (activeKey === null || !entryByKey.has(activeKey)) return;
    updateSidebarLayout((current) => {
      const nextRecent = [
        activeKey,
        ...current.recentKeys.filter((key) => key !== activeKey && entryByKey.has(key)),
      ].slice(0, MAX_RECENT_ENTRIES);
      if (
        nextRecent.length === current.recentKeys.length &&
        nextRecent.every((key, index) => key === current.recentKeys[index])
      ) {
        return current;
      }
      return { ...current, recentKeys: nextRecent };
    });
  }, [activeKey, entryByKey]);

  const { recentEntries, pinnedVisible, pinnedMode } = useStudioSettings();
  const recentKeys = (() => {
    const visited = layout.recentKeys.filter((key) => entryByKey.has(key));
    if (visited.length === 0) {
      return [...entries]
        .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
        .slice(0, recentEntries)
        .map((entry) => entry.key);
    }
    if (activeKey && entryByKey.has(activeKey) && !visited.includes(activeKey)) {
      return [activeKey, ...visited].slice(0, recentEntries);
    }
    return visited.slice(0, recentEntries);
  })();

  const [modLinks] = useModProjects();
  const allProjectEntries = orderedEntries(
    entries.filter((entry) => entry.section === "projects"),
    layout.projectOrder,
  );
  const modEntries = allProjectEntries.filter((entry) => entry.key in modLinks);
  const projectEntries = allProjectEntries.filter((entry) => !(entry.key in modLinks));

  const isOutsideProjects = (entry: SidebarEntry) =>
    entry.parentKey === undefined || !entryByKey.has(entry.parentKey);
  const childrenByProject = new Map<string, SidebarEntry[]>();
  for (const entry of orderedEntries(
    entries.filter((entry) => entry.section === "threads" && !isOutsideProjects(entry)),
    layout.threadOrder,
  )) {
    const siblings = childrenByProject.get(entry.parentKey!);
    if (siblings) siblings.push(entry);
    else childrenByProject.set(entry.parentKey!, [entry]);
  }

  const discussionEntries = orderedEntries(
    entries.filter((entry) => entry.section === "threads" && isOutsideProjects(entry)),
    layout.threadOrder,
  );

  const isEntryPinned = (entry: SidebarEntry): boolean =>
    entry.serverPinned || pinnedKeysFor(layout, entry.section).includes(entry.key);
  const pinnedEntries = orderedEntries(entries.filter(isEntryPinned), layout.pinnedOrder);

  const sectionEntries: Record<SidebarSectionId, readonly SidebarEntry[]> = {
    pinned: pinnedEntries,
    pinnedProjects: pinnedEntries.filter((entry) => entry.section === "projects"),
    pinnedThreads: pinnedEntries.filter((entry) => entry.section === "threads"),
    recent: recentKeys.flatMap((key) => entryByKey.get(key) ?? []),
    mods: modEntries,
    projects: projectEntries,
    threads: discussionEntries,
    trash: [],
  };
  const shownSections = layout.sections.filter((section) => {
    if (section === "mods") return modEntries.length > 0;
    return pinnedMode === "split"
      ? section !== "pinned"
      : section !== "pinnedProjects" && section !== "pinnedThreads";
  });

  const [editing, setEditing] = useState<RowRef | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const collisionDetection: CollisionDetection = (args) => {
    const dragged = args.active.data.current;
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((container) => {
        const data = container.data.current;
        if (data?.type !== dragged?.type) return false;
        // A row only moves inside its own section.
        return data?.type !== "item" || data.section === dragged?.section;
      }),
    });
  };

  const navigateToEntry = (entry: SidebarEntry) => {
    setOpenMobile(false);
    if (entry.projectRef && entry.kind === "project") {
      const { environmentId, projectId } = entry.projectRef;
      void router.navigate({
        to: "/project/$environmentId/$projectId",
        params: { environmentId, projectId },
      });
      return;
    }
    if (entry.threadRef) {
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(entry.threadRef),
      });
      return;
    }
    if (entry.draftId) {
      void router.navigate({
        to: "/draft/$draftId",
        params: { draftId: entry.draftId },
      });
    }
  };

  const startRename = (entry: SidebarEntry, section: SidebarSectionId) => {
    setContextMenu(null);
    setEditing({ key: entry.key, section });
    setEditingValue(entry.title === UNNAMED_ENTRY_TITLE ? "" : entry.title);
  };

  const commitRename = (key: string, value: string) => {
    setEditing(null);
    const name = value.trim() || UNNAMED_ENTRY_TITLE;
    updateSidebarLayout((current) =>
      current.customNames[key] === name
        ? current
        : { ...current, customNames: { ...current.customNames, [key]: name } },
    );
    const parsed = parseEntryKey(key);
    if (parsed?.kind === "project") {
      void updateProject({
        environmentId: parsed.environmentId,
        input: { projectId: parsed.id, title: name },
      });
    } else if (parsed?.kind === "thread") {
      void updateThreadMetadata({
        environmentId: parsed.environmentId,
        input: { threadId: parsed.id, title: name },
      });
    }
  };

  const togglePin = (entry: SidebarEntry) => {
    setContextMenu(null);
    const pinned = isEntryPinned(entry);
    const effectiveServerPinned = pinned || entry.serverPinned;
    updateSidebarLayout((current) => {
      const currentPinned = pinnedKeysFor(current, entry.section);
      const nextPinned = pinned
        ? currentPinned.filter((key) => key !== entry.key)
        : [...new Set([...currentPinned, entry.key])];
      return entry.section === "projects"
        ? { ...current, pinnedProjects: nextPinned }
        : { ...current, pinnedThreads: nextPinned };
    });
    const parsed = parseEntryKey(entry.key);
    if (parsed?.kind === "project") {
      void updateProject({
        environmentId: parsed.environmentId,
        input: { projectId: parsed.id, pinned: !effectiveServerPinned },
      });
    } else if (parsed?.kind === "thread") {
      void (effectiveServerPinned
        ? unpinThreadCommand({
            environmentId: parsed.environmentId,
            input: { threadId: parsed.id },
          })
        : pinThreadCommand({
            environmentId: parsed.environmentId,
            input: { threadId: parsed.id },
          }));
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingId(null);
    const active = event.active.data.current;
    const over = event.over?.data.current;
    if (!active || !over) return;

    if (active.type === "section" && over.type === "section") {
      const from = layout.sections.indexOf(active.section);
      const to = layout.sections.indexOf(over.section);
      if (from !== -1 && to !== -1 && from !== to) {
        updateSidebarLayout((current) => ({
          ...current,
          sections: moveItem(current.sections, from, to),
        }));
      }
      return;
    }

    if (active.type !== "item" || over.type !== "item" || active.section !== over.section) return;
    const section = active.section as SidebarSectionId;
    const displayed = sectionEntries[section];
    const from = displayed.findIndex((entry) => entry.key === active.key);
    const to = displayed.findIndex((entry) => entry.key === over.key);
    if (from === -1 || to === -1 || from === to) return;

    if (section === "recent") {
      const keys = recentKeys;
      updateSidebarLayout((current) => ({
        ...current,
        recentKeys: arrayMove(keys, from, to),
      }));
      return;
    }

    const moved = arrayMove([...displayed], from, to).map((entry) => entry.key);
    updateSidebarLayout((current) => {
      // Mods and projects share one saved order; each keeps the other's.
      if (section === "projects" || section === "mods") {
        const rest = current.projectOrder.filter((key) => !moved.includes(key));
        return { ...current, projectOrder: [...moved, ...rest] };
      }
      if (section === "threads") return { ...current, threadOrder: moved };
      const others = current.pinnedOrder.filter((key) => !moved.includes(key));
      return { ...current, pinnedOrder: [...moved, ...others] };
    });
  };

  const contextEntry = contextMenu === null ? null : (entryByKey.get(contextMenu.key) ?? null);
  const sectionLabels: Record<Exclude<SidebarSectionId, "trash">, string> = {
    pinned: labels.pinned,
    pinnedProjects: labels.pinnedProjects,
    pinnedThreads: labels.pinnedDiscussions,
    recent: labels.recent,
    mods: labels.modsInProgress,
    projects: labels.projects,
    threads: labels.discussions,
  };
  const emptyLabels: Record<Exclude<SidebarSectionId, "trash">, string> = {
    pinned: labels.emptyPinned,
    pinnedProjects: labels.emptyPinned,
    pinnedThreads: labels.emptyPinned,
    recent: labels.emptyRecent,
    mods: labels.emptyProjects,
    projects: labels.emptyProjects,
    threads: labels.emptyDiscussions,
  };

  return (
    <div data-claude-sidebar="" data-language={language}>
      <div data-claude-header="">
        <div data-language-switch="" role="group" aria-label={labels.language}>
          <button
            type="button"
            data-language-option=""
            data-active={language === "fr" ? "true" : undefined}
            aria-pressed={language === "fr"}
            onClick={() => setUiLanguage("fr")}
          >
            FR
          </button>
          <span data-language-divider="" aria-hidden="true" />
          <button
            type="button"
            data-language-option=""
            data-active={language === "en" ? "true" : undefined}
            aria-pressed={language === "en"}
            onClick={() => setUiLanguage("en")}
          >
            EN
          </button>
        </div>
        <div className="flex items-center gap-1">
          <SoundToggle />
          <FeedbackIconRow />
          <ModsButton />
          <StudioSettingsButton />
        </div>
      </div>

      <div className="mx-2 mb-2 flex gap-1">
        <SoftwareEntry />
        <ModWorkshopEntry />
      </div>

      <div
        role="tablist"
        aria-label={gt`Sidebar view`}
        className="mx-2 mb-2 flex gap-1 rounded-lg border bg-card p-0.5"
      >
        {(["threads", "skills"] as const).map((entry) => (
          <Button
            key={entry}
            type="button"
            role="tab"
            size="xs"
            variant={view === entry ? "secondary" : "ghost"}
            aria-selected={view === entry}
            data-feature={`tab-${entry}`}
            className="flex-1"
            onClick={() => setView(entry)}
          >
            {entry === "threads" ? gt({ context: "sidebar tab" })`Threads` : gt`Skills`}
          </Button>
        ))}
      </div>

      {view === "skills" ? (
        <SkillsPanel />
      ) : (
        <>
          <button
            type="button"
            data-claude-new=""
            onClick={() => {
              setOpenMobile(false);
              if (defaultProjectRef) void handleNewThread(defaultProjectRef);
            }}
          >
            <PlusIcon className="size-3.5" />
            <span>{labels.newThread}</span>
          </button>

          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={({ active }) => setDraggingId(String(active.id))}
            onDragCancel={() => setDraggingId(null)}
            onDragEnd={handleDragEnd}
          >
            <div data-claude-scroll="">
              <SortableContext
                items={shownSections.map((section) => `section:${section}`)}
                strategy={verticalListSortingStrategy}
              >
                {shownSections.map((section) =>
                  section === "trash" ? (
                    <TrashSortableSection key={section} draggingId={draggingId} labels={labels} />
                  ) : (
                    <SortableSection
                      key={section}
                      pinnedVisible={section.startsWith("pinned") ? pinnedVisible : 0}
                      section={section}
                      label={sectionLabels[section]}
                      emptyLabel={emptyLabels[section]}
                      draggingId={draggingId}
                      entries={sectionEntries[section]}
                      childrenByProject={
                        section === "projects" || section === "mods" ? childrenByProject : undefined
                      }
                      onNewInProject={(entry) => {
                        setOpenMobile(false);
                        if (entry.projectRef) void handleNewThread(entry.projectRef);
                      }}
                      onNewOutside={
                        section === "threads" && outsideEnvironmentId
                          ? () => {
                              setOpenMobile(false);
                              void startScratchThread(outsideEnvironmentId);
                            }
                          : undefined
                      }
                      activeKey={activeKey}
                      editingKey={editing?.section === section ? editing.key : null}
                      editingValue={editingValue}
                      labels={labels}
                      isEntryPinned={isEntryPinned}
                      onEditingValueChange={setEditingValue}
                      onCommitRename={commitRename}
                      onCancelRename={() => setEditing(null)}
                      onStartRename={(entry) => startRename(entry, section)}
                      onTogglePin={togglePin}
                      onOpen={navigateToEntry}
                      onContextMenu={(entry, event) => {
                        event.preventDefault();
                        setContextMenu({
                          key: entry.key,
                          section,
                          x: Math.min(event.clientX, window.innerWidth - 180),
                          y: Math.min(event.clientY, window.innerHeight - 140),
                        });
                      }}
                    />
                  ),
                )}
              </SortableContext>
            </div>
          </DndContext>
        </>
      )}

      <QuotaCard />

      {contextMenu !== null && contextEntry !== null ? (
        <>
          <div
            style={{ position: "fixed", inset: 0, zIndex: 59 }}
            onClick={() => setContextMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setContextMenu(null);
            }}
          />
          <div
            data-claude-context-menu=""
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
          >
            <button
              type="button"
              data-claude-context-item=""
              role="menuitem"
              onClick={() => startRename(contextEntry, contextMenu.section)}
            >
              <PencilIcon className="size-3.5" />
              {labels.rename}
            </button>
            <button
              type="button"
              data-claude-context-item=""
              role="menuitem"
              onClick={() => togglePin(contextEntry)}
            >
              {isEntryPinned(contextEntry) ? (
                <PinOffIcon className="size-3.5" />
              ) : (
                <PinIcon className="size-3.5" />
              )}
              {isEntryPinned(contextEntry) ? labels.unpin : labels.pin}
            </button>
            <button
              type="button"
              data-claude-context-item=""
              role="menuitem"
              onClick={() => {
                setContextMenu(null);
                navigateToEntry(contextEntry);
              }}
            >
              <FolderIcon className="size-3.5" />
              {labels.open}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function SortableSection(props: {
  readonly section: SidebarSectionId;
  readonly label: string;
  readonly emptyLabel: string;
  readonly draggingId: string | null;
  readonly entries: readonly SidebarEntry[];
  readonly childrenByProject: ReadonlyMap<string, readonly SidebarEntry[]> | undefined;
  readonly onNewInProject: (entry: SidebarEntry) => void;
  readonly onNewOutside: (() => void) | undefined;
  readonly pinnedVisible: number;
  readonly activeKey: string | null;
  readonly editingKey: string | null;
  readonly editingValue: string;
  readonly labels: ReturnType<typeof claudeSidebarLabels>;
  readonly isEntryPinned: (entry: SidebarEntry) => boolean;
  readonly onEditingValueChange: (value: string) => void;
  readonly onCommitRename: (key: string, value: string) => void;
  readonly onCancelRename: () => void;
  readonly onStartRename: (entry: SidebarEntry) => void;
  readonly onTogglePin: (entry: SidebarEntry) => void;
  readonly onOpen: (entry: SidebarEntry) => void;
  readonly onContextMenu: (entry: SidebarEntry, event: MouseEvent) => void;
}) {
  const sectionId = `section:${props.section}`;
  const gt = useGT();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sectionId,
    data: { type: "section", section: props.section },
  });
  const dragging = props.draggingId === sectionId || isDragging;
  // Past the limit a pinned section scrolls on its own, so no entry is out of reach.
  const scrolls = props.pinnedVisible > 0 && props.entries.length > props.pinnedVisible;
  const row = (entry: SidebarEntry, nested = false) => (
    <SortableEntryRow
      key={entry.key}
      section={props.section}
      entry={entry}
      nested={nested}
      onNewInProject={props.onNewInProject}
      active={props.activeKey === entry.key}
      editing={props.editingKey === entry.key}
      editingValue={props.editingValue}
      pinned={props.isEntryPinned(entry)}
      draggingId={props.draggingId}
      labels={props.labels}
      onEditingValueChange={props.onEditingValueChange}
      onCommitRename={props.onCommitRename}
      onCancelRename={props.onCancelRename}
      onStartRename={props.onStartRename}
      onTogglePin={props.onTogglePin}
      onOpen={props.onOpen}
      onContextMenu={props.onContextMenu}
    />
  );
  const tree = (entry: SidebarEntry) => {
    const children = props.childrenByProject?.get(entry.key) ?? [];
    const all = expanded.has(entry.key);
    const shown = all
      ? children
      : children.filter((child, index) => index < PROJECT_PREVIEW || child.key === props.activeKey);
    return (
      <Fragment key={entry.key}>
        {row(entry)}
        {props.section === "mods" ? <ModActions projectKey={entry.key} /> : null}
        {shown.map((child) => row(child, true))}
        {children.length > shown.length || (all && children.length > PROJECT_PREVIEW) ? (
          <button
            type="button"
            className="cursor-pointer ps-9 text-muted-foreground text-xs hover:text-foreground"
            onClick={() => {
              const next = new Set(expanded);
              if (!next.delete(entry.key)) next.add(entry.key);
              setExpanded(next);
            }}
          >
            {all ? gt`Show less` : `+${children.length - shown.length}`}
          </button>
        ) : null}
      </Fragment>
    );
  };

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-claude-section={props.section}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        data-claude-section-header=""
        data-dragging={dragging ? "true" : undefined}
        data-tip={props.labels.dragHint}
        aria-label={props.labels.dragHint}
        {...attributes}
        {...listeners}
      >
        <GripVerticalIcon className="size-3 opacity-60" />
        <span>{props.label}</span>
        {props.section !== "recent" ? (
          <span className="ml-auto text-3xs font-normal opacity-70">{props.entries.length}</span>
        ) : null}
      </button>
      {props.onNewOutside ? (
        <button type="button" data-claude-new="" onClick={props.onNewOutside}>
          <PlusIcon className="size-3.5" />
          <span>{gt`New chat without a project`}</span>
        </button>
      ) : null}
      <SortableContext
        items={props.entries.map((entry) => `item:${props.section}:${entry.key}`)}
        strategy={verticalListSortingStrategy}
      >
        <div>
          {props.entries.length === 0 ? (
            <div className="px-2 py-1 text-xs text-muted-foreground">{props.emptyLabel}</div>
          ) : (
            <div
              className={scrolls ? "overflow-y-auto" : undefined}
              style={scrolls ? { maxHeight: `${props.pinnedVisible * 2}rem` } : undefined}
            >
              {props.entries.map(tree)}
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableEntryRow(props: {
  readonly section: SidebarSectionId;
  readonly entry: SidebarEntry;
  readonly active: boolean;
  readonly editing: boolean;
  readonly editingValue: string;
  readonly pinned: boolean;
  readonly draggingId: string | null;
  /** A discussion listed under its project; it follows the project rather than being dragged. */
  readonly nested: boolean;
  readonly onNewInProject: (entry: SidebarEntry) => void;
  readonly labels: ReturnType<typeof claudeSidebarLabels>;
  readonly onEditingValueChange: (value: string) => void;
  readonly onCommitRename: (key: string, value: string) => void;
  readonly onCancelRename: () => void;
  readonly onStartRename: (entry: SidebarEntry) => void;
  readonly onTogglePin: (entry: SidebarEntry) => void;
  readonly onOpen: (entry: SidebarEntry) => void;
  readonly onContextMenu: (entry: SidebarEntry, event: MouseEvent) => void;
}) {
  // An entry may show in several sections, so each row's drag id names its own.
  const rowId = `${props.nested ? "nested" : "item"}:${props.section}:${props.entry.key}`;
  const gt = useGT();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: rowId,
    data: { type: "item", section: props.section, key: props.entry.key },
    disabled: props.nested,
  });
  const dragging = props.draggingId === rowId || isDragging;
  const Icon = props.entry.kind === "project" ? FolderIcon : MessageSquareIcon;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        ...(props.nested ? { marginInlineStart: "1.25rem" } : {}),
      }}
      data-claude-row=""
      data-active={props.active ? "true" : undefined}
      data-pinned={props.pinned ? "true" : undefined}
      data-dragging={dragging ? "true" : undefined}
      onClick={() => {
        if (!props.editing) props.onOpen(props.entry);
      }}
      onContextMenu={(event) => props.onContextMenu(props.entry, event)}
    >
      {props.nested ? null : (
        <button
          type="button"
          ref={setActivatorNodeRef}
          data-claude-icon-button=""
          data-tip={props.labels.dragHint}
          aria-label={props.labels.dragHint}
          {...attributes}
          {...listeners}
          onClick={(event) => event.stopPropagation()}
        >
          <GripVerticalIcon className="size-3" />
        </button>
      )}
      <Icon className="size-3.5 shrink-0 opacity-80" />
      {props.editing ? (
        <input
          data-claude-rename-input=""
          autoFocus
          value={props.editingValue}
          placeholder={UNNAMED_ENTRY_TITLE}
          aria-label={props.labels.rename}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => props.onEditingValueChange(event.target.value)}
          onBlur={() => props.onCommitRename(props.entry.key, props.editingValue)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              props.onCommitRename(props.entry.key, props.editingValue);
            } else if (event.key === "Escape") {
              event.preventDefault();
              props.onCancelRename();
            }
          }}
        />
      ) : (
        <span data-claude-row-title="">{props.entry.title}</span>
      )}
      {props.section === "mods" && !props.nested ? <span data-mod-badge="">MOD</span> : null}
      <div data-claude-row-actions="">
        {props.entry.kind === "project" ? (
          <button
            type="button"
            data-claude-icon-button=""
            data-tip={gt`New chat`}
            aria-label={gt`New chat`}
            onClick={(event) => {
              event.stopPropagation();
              props.onNewInProject(props.entry);
            }}
          >
            <PlusIcon className="size-3" />
          </button>
        ) : null}
        <TrashButton targets={[{ key: props.entry.key, title: props.entry.title }]} />
        <button
          type="button"
          data-claude-icon-button=""
          data-tip={props.labels.rename}
          aria-label={props.labels.rename}
          onClick={(event) => {
            event.stopPropagation();
            props.onStartRename(props.entry);
          }}
        >
          <PencilIcon className="size-3" />
        </button>
        <button
          type="button"
          data-claude-icon-button=""
          data-pinned={props.pinned ? "true" : undefined}
          data-tip={props.pinned ? props.labels.unpin : props.labels.pin}
          aria-label={props.pinned ? props.labels.unpin : props.labels.pin}
          onClick={(event) => {
            event.stopPropagation();
            props.onTogglePin(props.entry);
          }}
        >
          {props.pinned ? <PinOffIcon className="size-3" /> : <PinIcon className="size-3" />}
        </button>
      </div>
    </div>
  );
}

/** "Recently deleted", folded until asked for and dragged like the other sections. */
function TrashSortableSection(props: {
  readonly draggingId: string | null;
  readonly labels: ReturnType<typeof claudeSidebarLabels>;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const count = useTrash().length;
  const sectionId = "section:trash";
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: sectionId, data: { type: "section", section: "trash" } });

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-claude-section="trash"
      data-feature="trash"
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        data-claude-section-header=""
        data-dragging={props.draggingId === sectionId || isDragging ? "true" : undefined}
        data-tip={props.labels.dragHint}
        {...attributes}
        {...listeners}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <GripVerticalIcon className="size-3 opacity-60" />
        <span>{gt`Recently deleted`}</span>
        <ChevronRightIcon aria-hidden className={open ? "size-3 rotate-90" : "size-3"} />
        <span className="ml-auto text-3xs font-normal opacity-70">{count}</span>
      </button>
      {open ? <TrashItems /> : null}
    </section>
  );
}

export const ClaudeSidebar = studioModule("ClaudeSidebar", ClaudeSidebarModule);
