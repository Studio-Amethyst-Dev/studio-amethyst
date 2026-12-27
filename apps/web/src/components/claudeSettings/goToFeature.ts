import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";

import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { setLocalStorageItem } from "../../hooks/useLocalStorage";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useOptionalSidebar } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { spotlight, waitForElement } from "./spotlight";

export interface FeatureTarget {
  /** The screen that holds the feature. */
  readonly where: "sidebar" | "thread" | "draft" | "project";
  readonly selector: string;
  /** Buttons that open the drawer or menu holding it, in order. */
  readonly open?: ReadonlyArray<string>;
}

/** Closes the settings, goes to the feature and lights it up. */
export function useGoToFeature(close: () => void) {
  const gt = useGT();
  const router = useRouter();
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const { defaultProjectRef, handleNewThread } = useHandleNewThread();
  const sidebar = useOptionalSidebar();

  const latestThread = () =>
    threads
      .filter((thread) => thread.archivedAt == null && thread.lineage.parentThreadId === null)
      .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .at(0);

  const navigate = async (where: FeatureTarget["where"]) => {
    if (where === "sidebar") {
      setLocalStorageItem("t3code:sidebar-view", "studio", Schema.String);
      if (sidebar?.isMobile) sidebar.setOpenMobile(true);
      else sidebar?.setOpen(true);
      return true;
    }
    if (sidebar?.isMobile) sidebar.setOpenMobile(false);
    if (where === "project") {
      const project =
        projects.find((entry) => entry.id === defaultProjectRef?.projectId) ?? projects[0];
      if (!project) return false;
      await router.navigate({
        to: "/project/$environmentId/$projectId",
        params: { environmentId: project.environmentId, projectId: project.id },
      });
      return true;
    }
    const thread = where === "thread" ? latestThread() : undefined;
    if (thread) {
      await router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
      });
      return true;
    }
    const ref =
      defaultProjectRef ??
      (projects[0] ? scopeProjectRef(projects[0].environmentId, projects[0].id) : null);
    if (!ref) return false;
    await handleNewThread(ref);
    return true;
  };

  return async (target: FeatureTarget) => {
    close();
    if (!(await navigate(target.where))) {
      toastManager.add({ type: "info", title: gt`Add a project first to see this feature.` });
      return;
    }
    for (const opener of target.open ?? []) {
      if (await waitForElement(target.selector, 500)) break;
      (await waitForElement(opener, 1_500))?.click();
    }
    const element = await waitForElement(target.selector);
    if (element) spotlight(element);
    else toastManager.add({ type: "info", title: gt`This feature is not shown on this screen.` });
  };
}
