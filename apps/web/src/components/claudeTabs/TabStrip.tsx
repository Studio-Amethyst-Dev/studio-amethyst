import { useAtomValue } from "@effect/atom-react";
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { PlusIcon, PuzzleIcon, XIcon } from "lucide-react";
import { useEffect } from "react";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { randomUUID } from "../../lib/utils";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { useProjects, useQuietThreadShell, useQuietThreadShells } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { DuoStatus } from "../claudeDuo/DuoStatus";
import { useMods } from "../claudeMods/mods";
import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { closeTab, EMPTY_TARGET, showTarget, type TabsState, type TabTarget } from "./tabs";

const State = Schema.Struct({
  tabs: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      target: Schema.Struct({
        kind: Schema.Literals(["thread", "draft", "project", "mods", "empty"]),
        environmentId: Schema.String,
        id: Schema.String,
      }),
    }),
  ),
  active: Schema.String,
});
const EMPTY: TabsState = { tabs: [], active: "" };

function Tab(props: {
  readonly target: TabTarget;
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { target } = props;
  const projects = useProjects();
  const shell = useQuietThreadShell(
    target.kind === "thread"
      ? scopeThreadRef(EnvironmentId.make(target.environmentId), ThreadId.make(target.id))
      : null,
  );
  const draft = useComposerDraftStore((store) =>
    target.kind === "draft" ? store.getDraftSession(target.id as DraftId) : null,
  );
  const picked = useComposerDraftStore((store) =>
    target.kind === "draft"
      ? (store.getComposerDraft(target.id as DraftId)?.activeProvider ?? store.stickyActiveProvider)
      : null,
  );
  const providers = deriveProviderInstanceEntries(useAtomValue(primaryServerProvidersAtom));
  const projectId = target.kind === "project" ? target.id : (shell?.projectId ?? draft?.projectId);
  const project = projects.find((entry) => entry.id === projectId);
  const entry = providers.find(
    (item) => item.instanceId === (shell?.modelSelection.instanceId ?? picked),
  );
  const discussion =
    target.kind === "thread"
      ? { environmentId: EnvironmentId.make(target.environmentId), threadId: target.id }
      : draft
        ? { environmentId: draft.environmentId, threadId: draft.threadId }
        : null;
  const mods = useMods();
  const title =
    target.kind === "mods"
      ? (mods.find((item) => item.mod.id === target.id)?.mod.name ?? gt`Mod Workshop`)
      : target.kind === "project"
        ? (project?.title ?? gt`Project`)
        : target.kind === "draft"
          ? gt`New discussion · ${{ project: project?.title ?? "" }}`
          : target.kind === "empty"
            ? gt`New tab`
            : (shell?.title ?? gt`Discussion`);
  return (
    <div
      className={
        props.active
          ? "flex max-w-52 shrink-0 items-center rounded-md border border-primary/35 bg-primary/25"
          : "flex max-w-52 shrink-0 items-center rounded-md border border-transparent hover:bg-accent"
      }
    >
      <button
        type="button"
        role="tab"
        aria-selected={props.active}
        className="flex min-w-0 items-center gap-1.5 px-2 py-1 text-xs"
        onClick={props.onSelect}
      >
        {entry ? (
          <ProviderInstanceIcon
            driverKind={entry.driverKind}
            displayName={entry.displayName}
            accentColor={entry.accentColor}
            className="size-3.5"
          />
        ) : null}
        {target.kind === "mods" ? <PuzzleIcon className="size-3.5" /> : null}
        <span className="truncate">{title}</span>
        {discussion ? (
          <DuoStatus
            threadKey={scopedThreadKey(
              scopeThreadRef(discussion.environmentId, ThreadId.make(discussion.threadId)),
            )}
          />
        ) : null}
      </button>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost"
        aria-label={gt`Close the tab ${{ name: title }}`}
        data-tip={gt`Close the tab`}
        onClick={props.onClose}
      >
        <XIcon />
      </Button>
    </div>
  );
}

function TabStripModule(props: {
  readonly kind: TabTarget["kind"];
  readonly environmentId: string;
  readonly id: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const handleNewThread = useNewThreadHandler();
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const [state, setState] = useLocalStorage("t3code:studio-tabs:v1", EMPTY, State);
  const { kind, environmentId, id } = props;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records in localStorage what the route shows
  useEffect(() => {
    setState((current) => showTarget(current, { kind, environmentId, id }, randomUUID()));
  }, [kind, environmentId, id, setState]);

  const go = (target: TabTarget) => {
    if (target.kind === "thread") {
      const ref = scopeThreadRef(
        EnvironmentId.make(target.environmentId),
        ThreadId.make(target.id),
      );
      void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
    } else if (target.kind === "draft") {
      void navigate({ to: "/draft/$draftId", params: { draftId: target.id as DraftId } });
    } else if (target.kind === "project") {
      void navigate({
        to: "/project/$environmentId/$projectId",
        params: {
          environmentId: EnvironmentId.make(target.environmentId),
          projectId: ProjectId.make(target.id),
        },
      });
    } else if (target.kind === "mods") {
      void navigate({ to: "/mods", search: target.id ? { mod: target.id } : {} });
    } else {
      void navigate({ to: "/" });
    }
  };

  const addEmptyTab = () => {
    const key = randomUUID();
    setState((current) => ({
      tabs: [...current.tabs, { key, target: EMPTY_TARGET }],
      active: key,
    }));
  };
  const open = (target: TabTarget) => {
    addEmptyTab();
    setState((current) => showTarget(current, target, randomUUID()));
    go(target);
  };
  const newDiscussion = async (project: (typeof projects)[number]) => {
    addEmptyTab();
    const opened = await handleNewThread(scopeProjectRef(project.environmentId, project.id));
    if (!opened) return;
    // The draft may be the one already on screen, which no route change would report.
    setState((current) =>
      showTarget(current, { kind: "draft", environmentId: "", id: opened.draftId }, randomUUID()),
    );
  };
  const close = (key: string) => {
    const next = closeTab(state, key);
    setState(next);
    if (state.active === key) {
      go(next.tabs.find((tab) => tab.key === next.active)?.target ?? EMPTY_TARGET);
    }
  };

  const recent = threads
    .filter((thread) => thread.archivedAt == null && thread.lineage.parentThreadId === null)
    .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, 8);

  return (
    <div
      role="tablist"
      aria-label={gt`Open tabs`}
      data-feature="tabs"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b bg-background px-2 py-1"
    >
      {state.tabs.map((tab) => (
        <Tab
          key={tab.key}
          target={tab.target}
          active={tab.key === state.active}
          onSelect={() => {
            setState((current) => ({ ...current, active: tab.key }));
            go(tab.target);
          }}
          onClose={() => close(tab.key)}
        />
      ))}
      <Menu>
        <MenuTrigger
          render={
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Open a new tab`}
              data-tip={gt`Open a new tab`}
            />
          }
        >
          <PlusIcon />
        </MenuTrigger>
        <MenuPopup align="start">
          {projects.map((project) => (
            <MenuItem
              key={`new:${project.environmentId}:${project.id}`}
              onClick={() => void newDiscussion(project)}
            >
              {gt`New discussion · ${{ project: project.title }}`}
            </MenuItem>
          ))}
          {projects.map((project) => (
            <MenuItem
              key={`project:${project.environmentId}:${project.id}`}
              onClick={() =>
                open({ kind: "project", environmentId: project.environmentId, id: project.id })
              }
            >
              {gt`Project: ${{ name: project.title }}`}
            </MenuItem>
          ))}
          {recent.map((thread) => (
            <MenuItem
              key={`${thread.environmentId}:${thread.id}`}
              onClick={() =>
                open({ kind: "thread", environmentId: thread.environmentId, id: thread.id })
              }
            >
              {thread.title}
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
    </div>
  );
}

export const TabStrip = studioModule("TabStrip", TabStripModule);
