import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent } from "react";

import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useThreadActions } from "../../hooks/useThreadActions";
import { readLocalApi } from "../../localApi";
import { readProject, readThreadShell } from "../../state/entities";
import { resolveThreadRouteRef } from "../../threadRoutes";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import {
  addToTrash,
  DAY_MS,
  readTrash,
  removeFromTrash,
  setDeleteHandler,
  type TrashTarget,
} from "../../trashStore";
import { readStudioSettings } from "../claudeSettings/studioSettings";
import { discardComposerDraft } from "../../lib/discardComposerDraft";
import { toastManager } from "../ui/toast";

const HOUR_MS = 3_600_000;

function parseKey(key: string) {
  const [kind, first = "", second = ""] = key.split(":");
  if (kind === "draft") return { kind, draftId: DraftId.make(first) } as const;
  const environmentId = EnvironmentId.make(first);
  return kind === "project"
    ? ({ kind, environmentId, projectId: ProjectId.make(second) } as const)
    : ({ kind: "thread", environmentId, threadId: ThreadId.make(second) } as const);
}

/** Deletes on request, and erases what has outlived the trash delay. */
export function TrashCoordinator() {
  const gt = useGT();
  const router = useRouter();
  const { deleteThread } = useThreadActions();
  const deleteThreadCommand = useOrchestrationCommand(threadEnvironment.delete, {
    reportFailure: false,
  });
  const deleteProject = useOrchestrationCommand(projectEnvironment.delete, {
    reportFailure: false,
  });

  /** True once nothing is left to erase. `quiet` never opens a dialog. */
  const erase = async (key: string, quiet: boolean): Promise<boolean> => {
    const entry = parseKey(key);
    if (entry.kind === "draft") {
      discardComposerDraft(entry.draftId);
      return true;
    }
    if (entry.kind === "project") {
      const result = await deleteProject({
        environmentId: entry.environmentId,
        input: { projectId: entry.projectId, force: true },
      });
      if (result._tag === "Success") {
        useComposerDraftStore
          .getState()
          .clearProjectDraftThreadId(scopeProjectRef(entry.environmentId, entry.projectId));
        return true;
      }
      return readProject(scopeProjectRef(entry.environmentId, entry.projectId)) === null && !quiet;
    }
    const ref = scopeThreadRef(entry.environmentId, entry.threadId);
    const result = quiet
      ? await deleteThreadCommand({
          environmentId: entry.environmentId,
          input: { threadId: entry.threadId },
        })
      : await deleteThread(ref);
    // A thread that no longer exists keeps failing; drop it when the user asks.
    return result._tag === "Success" || (!quiet && readThreadShell(ref) === null);
  };

  const eraseAll = async (targets: ReadonlyArray<TrashTarget>, quiet: boolean) => {
    let failed = false;
    for (const target of targets) {
      if (await erase(target.key, quiet)) removeFromTrash([target.key]);
      else failed = true;
    }
    if (failed && !quiet) {
      toastManager.add({ type: "error", title: gt`Some items could not be deleted.` });
    }
  };

  const confirmErase = async (targets: ReadonlyArray<TrashTarget>) => {
    const [first] = targets;
    if (!first) return;
    const question =
      targets.length === 1
        ? gt`Permanently delete "${{ title: first.title }}"?`
        : gt`Permanently delete ${{ count: targets.length }} items?`;
    const confirmed = await readLocalApi()?.dialogs.confirm(
      `${question}\n${gt`This cannot be undone.`}`,
      { variant: "destructive" },
    );
    if (confirmed) await eraseAll(targets, false);
  };

  /** Whether the screen shows one of these entries, or a discussion of one of these projects. */
  const isOnScreen = (targets: ReadonlyArray<TrashTarget>) => {
    const keys = new Set(targets.map((target) => target.key));
    const params = router.state.matches.at(-1)?.params ?? {};
    const ref = resolveThreadRouteRef(params);
    const { draftId, environmentId, projectId } = params as Record<string, string | undefined>;
    if (ref) {
      const thread = readThreadShell(ref);
      return (
        keys.has(`thread:${ref.environmentId}:${ref.threadId}`) ||
        keys.has(`project:${ref.environmentId}:${thread?.projectId}`)
      );
    }
    if (draftId) {
      const session = useComposerDraftStore.getState().getDraftSession(DraftId.make(draftId));
      return (
        keys.has(`draft:${draftId}`) ||
        keys.has(`project:${session?.environmentId}:${session?.projectId}`)
      );
    }
    return keys.has(`project:${environmentId}:${projectId}`);
  };

  const onDelete = useEffectEvent((targets: ReadonlyArray<TrashTarget>) => {
    // Entries already in the trash are only ever asked to go for good.
    const binned = new Set(readTrash().map((item) => item.key));
    const { trashEnabled } = readStudioSettings();
    if (!trashEnabled || targets.every((target) => binned.has(target.key))) {
      void confirmErase(targets);
      return;
    }
    // Read before the entries leave the lists.
    const open = isOnScreen(targets);
    addToTrash(targets);
    if (open) void router.navigate({ to: "/", replace: true });
  });

  const purge = useEffectEvent(() => {
    const limit = Date.now() - readStudioSettings().trashDays * DAY_MS;
    void eraseAll(
      readTrash().filter((item) => item.deletedAt <= limit),
      true,
    );
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the one handler rows call, until unmount
  useEffect(() => {
    setDeleteHandler(onDelete);
    return () => setDeleteHandler(null);
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- timers that erase expired trash entries
  useEffect(() => {
    // The first pass waits for the environments to connect.
    const first = window.setTimeout(purge, 15_000);
    const timer = window.setInterval(purge, HOUR_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
