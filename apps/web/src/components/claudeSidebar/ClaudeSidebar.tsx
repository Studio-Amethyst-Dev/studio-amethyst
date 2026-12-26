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
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts/environment";
import { useLocation, useParams, useRouter } from "@tanstack/react-router";
import {
  FolderIcon,
  GripVerticalIcon,
  MessageSquareIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
} from "lucide-react";
import { type MouseEvent, useEffect, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react";
import { useShallow } from "zustand/react/shallow";

import {
  DraftId,
  composerDraftHasUserContent,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { setUiLanguage, useUiLanguage } from "../../i18n/localeSwitch";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams, isThreadRoutePathname } from "../../threadRoutes";
import { SoundToggle } from "../claudeNotice/CompletionNotices";
import { SkillsPanel } from "../claudeSkills/SkillsPanel";
import { SoftwareEntry } from "../claudeSoftware/SoftwareDialog";
import { StudioSettingsButton } from "../claudeSettings/StudioSettingsDialog";
import { ConnectAccountButton } from "../claudeAccounts/AccountHub";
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
}

interface ContextMenuState {
  readonly key: string;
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

function sectionOrderFor(
  layout: SidebarLayoutState,
  section: "projects" | "threads",
): readonly string[] {
  return section === "projects" ? layout.projectOrder : layout.threadOrder;
}

function pinnedKeysFor(
  layout: SidebarLayoutState,
  section: "projects" | "threads",
): readonly string[] {
  return section === "projects" ? layout.pinnedProjects : layout.pinnedThreads;
}

function withSectionOrder(
  layout: SidebarLayoutState,
  section: "projects" | "threads",
  order: readonly string[],
  pinned: readonly string[],
): SidebarLayoutState {
  return section === "projects"
    ? { ...layout, projectOrder: order, pinnedProjects: pinned }
    : { ...layout, threadOrder: order, pinnedThreads: pinned };
}

function useLayout(): SidebarLayoutState {
  return useSyncExternalStore(subscribeSidebarLayout, readSidebarLayout, readSidebarLayout);
}

export function ClaudeSidebar() {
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
    select: (params) => params.projectKey as string | undefined,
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

  const drafts = useComposerDraftStore(
    useShallow((store) => {
      const listed: { id: DraftId; createdAt: string }[] = [];
      for (const [draftKey, session] of Object.entries(store.draftThreadsByThreadKey)) {
        if (session.promotedTo != null) continue;
        if (composerDraftHasUserContent(store.draftsByThreadKey[draftKey])) {
          listed.push({ id: DraftId.make(draftKey), createdAt: session.createdAt });
        }
      }
      listed.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      return listed;
    }),
  );

  const entries: readonly SidebarEntry[] = (() => {
    const result: SidebarEntry[] = [];
    for (const project of projects) {
      if (project.archivedAt != null) continue;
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
      const key = threadEntryKey(thread.environmentId, thread.id);
      result.push({
        key,
        kind: "thread",
        section: "threads",
        title: resolveDisplayName(key, thread.title, layout),
        timestamp: thread.updatedAt,
        serverPinned: thread.pinnedAt != null,
        threadRef: scopeThreadRef(thread.environmentId, thread.id),
      });
    }
    for (const draft of drafts) {
      const key = draftEntryKey(draft.id);
      result.push({
        key,
        kind: "draft",
        section: "threads",
        title: resolveDisplayName(key, UNNAMED_ENTRY_TITLE, layout),
        timestamp: draft.createdAt,
        serverPinned: false,
        draftId: draft.id,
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

  const { recentEntries, pinnedVisible } = useStudioSettings();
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

  const projectEntries = (() => {
    const ordered = orderedEntries(
      entries.filter((entry) => entry.section === "projects"),
      layout.projectOrder,
    );
    const pinnedSet = new Set([
      ...layout.pinnedProjects,
      ...ordered.filter((entry) => entry.serverPinned).map((entry) => entry.key),
    ]);
    return {
      pinned: ordered.filter((entry) => pinnedSet.has(entry.key)),
      unpinned: ordered.filter((entry) => !pinnedSet.has(entry.key)),
      pinnedSet,
    };
  })();

  const discussionEntries = (() => {
    const ordered = orderedEntries(
      entries.filter((entry) => entry.section === "threads"),
      layout.threadOrder,
    );
    const pinnedSet = new Set([
      ...layout.pinnedThreads,
      ...ordered.filter((entry) => entry.serverPinned).map((entry) => entry.key),
    ]);
    return {
      pinned: ordered.filter((entry) => pinnedSet.has(entry.key)),
      unpinned: ordered.filter((entry) => !pinnedSet.has(entry.key)),
      pinnedSet,
    };
  })();

  const sectionEntries = {
    recent: recentKeys.flatMap((key) => entryByKey.get(key) ?? []),
    projects: [...projectEntries.pinned, ...projectEntries.unpinned],
    threads: [...discussionEntries.pinned, ...discussionEntries.unpinned],
  };

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const collisionDetection: CollisionDetection = (args) => {
    const draggingType = args.active.data.current?.type;
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (container) => container.data.current?.type === draggingType,
      ),
    });
  };

  const navigateToEntry = (entry: SidebarEntry) => {
    setOpenMobile(false);
    if (entry.projectRef && entry.kind === "project") {
      // The project's latest discussion, else a thread ready to start in it.
      const { environmentId, projectId } = entry.projectRef;
      const latest = threads
        .filter(
          (thread) =>
            thread.environmentId === environmentId &&
            thread.projectId === projectId &&
            thread.archivedAt == null &&
            thread.lineage.parentThreadId === null,
        )
        .toSorted((left, right) =>
          right.updatedAt.toString().localeCompare(left.updatedAt.toString()),
        )
        .at(0);
      if (!latest) {
        void handleNewThread(entry.projectRef);
        return;
      }
      void router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(latest.environmentId, latest.id)),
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

  const startRename = (entry: SidebarEntry) => {
    setContextMenu(null);
    setEditingKey(entry.key);
    setEditingValue(entry.title === UNNAMED_ENTRY_TITLE ? "" : entry.title);
  };

  const commitRename = (key: string, value: string) => {
    setEditingKey(null);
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

  const isEntryPinned = (entry: SidebarEntry): boolean =>
    entry.section === "projects"
      ? projectEntries.pinnedSet.has(entry.key)
      : discussionEntries.pinnedSet.has(entry.key);

  const togglePin = (entry: SidebarEntry) => {
    setContextMenu(null);
    const pinned = isEntryPinned(entry);
    const effectiveServerPinned = pinned || entry.serverPinned;
    updateSidebarLayout((current) => {
      const currentPinned = pinnedKeysFor(current, entry.section);
      const nextPinned = pinned
        ? currentPinned.filter((key) => key !== entry.key)
        : [...new Set([...currentPinned, entry.key])];
      return withSectionOrder(
        current,
        entry.section,
        sectionOrderFor(current, entry.section),
        nextPinned,
      );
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

    const moved = arrayMove(displayed, from, to);
    const pinnedCount =
      section === "projects" ? projectEntries.pinned.length : discussionEntries.pinned.length;
    let nextPinned = [...pinnedKeysFor(layout, section)];
    if (from < pinnedCount && to >= pinnedCount) {
      nextPinned = nextPinned.filter((key) => key !== active.key);
    } else if (from >= pinnedCount && to < pinnedCount) {
      nextPinned = [...new Set([...nextPinned, active.key])];
    }
    updateSidebarLayout((current) =>
      withSectionOrder(
        current,
        section,
        moved.map((entry) => entry.key),
        nextPinned,
      ),
    );
  };

  const contextEntry = contextMenu === null ? null : (entryByKey.get(contextMenu.key) ?? null);
  const sectionLabel = (section: SidebarSectionId) => {
    if (section === "recent") return labels.recent;
    if (section === "projects") return labels.projects;
    return labels.discussions;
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
          <StudioSettingsButton />
        </div>
      </div>

      <ConnectAccountButton className="mx-2 mb-2" />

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
            className="flex-1"
            onClick={() => setView(entry)}
          >
            {entry === "threads" ? gt({ context: "sidebar tab" })`Threads` : gt`Skills`}
          </Button>
        ))}
      </div>

      <SoftwareEntry />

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
                items={layout.sections.map((section) => `section:${section}`)}
                strategy={verticalListSortingStrategy}
              >
                {layout.sections.map((section) => (
                  <SortableSection
                    key={section}
                    pinnedVisible={pinnedVisible}
                    section={section}
                    label={sectionLabel(section)}
                    emptyLabel={
                      section === "recent"
                        ? labels.emptyRecent
                        : section === "projects"
                          ? labels.emptyProjects
                          : labels.emptyDiscussions
                    }
                    draggingId={draggingId}
                    entries={sectionEntries[section]}
                    activeKey={activeKey}
                    editingKey={editingKey}
                    editingValue={editingValue}
                    labels={labels}
                    isEntryPinned={isEntryPinned}
                    onEditingValueChange={setEditingValue}
                    onCommitRename={commitRename}
                    onCancelRename={() => setEditingKey(null)}
                    onStartRename={startRename}
                    onTogglePin={togglePin}
                    onOpen={navigateToEntry}
                    onContextMenu={(entry, event) => {
                      event.preventDefault();
                      setContextMenu({
                        key: entry.key,
                        x: Math.min(event.clientX, window.innerWidth - 180),
                        y: Math.min(event.clientY, window.innerHeight - 140),
                      });
                    }}
                  />
                ))}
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
              onClick={() => startRename(contextEntry)}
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
  const pinned =
    props.section === "recent" || props.pinnedVisible === 0
      ? []
      : props.entries.filter(props.isEntryPinned);
  const scrolled = pinned.length > props.pinnedVisible ? pinned : [];
  const rest = props.entries.filter((entry) => !scrolled.includes(entry));
  const row = (entry: SidebarEntry) => (
    <SortableEntryRow
      key={entry.key}
      entry={entry}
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
      <SortableContext
        items={props.entries.map((entry) => `item:${entry.key}`)}
        strategy={verticalListSortingStrategy}
      >
        <div>
          {props.entries.length === 0 ? (
            <div className="px-2 py-1 text-xs text-muted-foreground">{props.emptyLabel}</div>
          ) : (
            <>
              {/* Pinned entries lead their section; past the limit they scroll on their own. */}
              {scrolled.length > 0 ? (
                <div
                  className="overflow-y-auto"
                  style={{ maxHeight: `${props.pinnedVisible * 2}rem` }}
                >
                  {scrolled.map(row)}
                </div>
              ) : null}
              {rest.map(row)}
            </>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableEntryRow(props: {
  readonly entry: SidebarEntry;
  readonly active: boolean;
  readonly editing: boolean;
  readonly editingValue: string;
  readonly pinned: boolean;
  readonly draggingId: string | null;
  readonly labels: ReturnType<typeof claudeSidebarLabels>;
  readonly onEditingValueChange: (value: string) => void;
  readonly onCommitRename: (key: string, value: string) => void;
  readonly onCancelRename: () => void;
  readonly onStartRename: (entry: SidebarEntry) => void;
  readonly onTogglePin: (entry: SidebarEntry) => void;
  readonly onOpen: (entry: SidebarEntry) => void;
  readonly onContextMenu: (entry: SidebarEntry, event: MouseEvent) => void;
}) {
  const rowId = `item:${props.entry.key}`;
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
    data: { type: "item", section: props.entry.section, key: props.entry.key },
  });
  const dragging = props.draggingId === rowId || isDragging;
  const Icon = props.entry.kind === "project" ? FolderIcon : MessageSquareIcon;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      data-claude-row=""
      data-active={props.active ? "true" : undefined}
      data-pinned={props.pinned ? "true" : undefined}
      data-dragging={dragging ? "true" : undefined}
      onClick={() => {
        if (!props.editing) props.onOpen(props.entry);
      }}
      onContextMenu={(event) => props.onContextMenu(props.entry, event)}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        data-claude-icon-button=""
        aria-label={props.labels.dragHint}
        {...attributes}
        {...listeners}
        onClick={(event) => event.stopPropagation()}
      >
        <GripVerticalIcon className="size-3" />
      </button>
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
      <div data-claude-row-actions="">
        <button
          type="button"
          data-claude-icon-button=""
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
