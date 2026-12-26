import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ComposerTrigger } from "@t3tools/shared/composerTrigger";
import { useGT, useMessages } from "gt-react";

import { useProjects, useQuietThreadShells } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { bridgeSlug } from "../claudeSoftware/format";
import type { ComposerCommandItem } from "./ComposerCommandMenu";

const MAX_EACH = 6;

/** What `#` names besides pull requests: connected software, discussions and projects. */
export function useHashReferences(
  trigger: ComposerTrigger | null,
  environmentId: EnvironmentId,
): ReadonlyArray<ComposerCommandItem> {
  const gt = useGT();
  const active = trigger?.kind === "pull-request";
  const software = useEnvironmentQuery(
    active ? serverEnvironment.software({ environmentId, input: {} }) : null,
    useMessages(),
  ).data?.items;
  const threads = useQuietThreadShells();
  const projects = useProjects();
  // A number is a pull request.
  if (!active || /^\d+$/.test(trigger.query)) return [];
  const query = trigger.query.toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(query);
  return [
    ...(software ?? [])
      .filter((item) => matches(item.name))
      .slice(0, MAX_EACH)
      .map((item) => ({
        id: `software:${item.id}`,
        type: "reference" as const,
        insert: `#${bridgeSlug(item.name)}`,
        label: `#${bridgeSlug(item.name)}`,
        description:
          item.status === "ready" ? gt`Connected software` : gt`Software needing attention`,
      })),
    ...threads
      .filter(
        (thread) =>
          thread.environmentId === environmentId && !thread.archivedAt && matches(thread.title),
      )
      .slice(0, MAX_EACH)
      .map((thread) => ({
        id: `hash-thread:${thread.id}`,
        type: "thread" as const,
        thread: scopeThreadRef(thread.environmentId, thread.id),
        label: thread.title,
        description: gt`Thread`,
      })),
    ...projects
      .filter(
        (project) =>
          project.environmentId === environmentId && !project.archivedAt && matches(project.title),
      )
      .slice(0, MAX_EACH)
      .map((project) => ({
        id: `hash-project:${project.id}`,
        type: "reference" as const,
        insert: `#${project.title.replace(/\s+/g, "-")} (${project.workspaceRoot})`,
        label: project.title,
        description: gt`Project`,
      })),
  ];
}
