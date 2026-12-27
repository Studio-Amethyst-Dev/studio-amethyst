import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { msg, useMessages } from "gt-react";
import { CheckIcon, MessagesSquareIcon } from "lucide-react";

import { useQuietThreadShells } from "../../state/entities";
import { ACTIVE_RUN_STATUSES, useDuoStore } from "./store";

/** The Duo mark of one discussion, with what its AIs are doing underneath. */
export function DuoStatus({ threadKey }: { readonly threadKey: string }) {
  const m = useMessages();
  const [duo] = useDuoStore();
  const threads = useQuietThreadShells();
  const members = new Set(Object.values(duo.groups[threadKey] ?? {}));
  if (duo.open[threadKey] !== true && members.size === 0) return null;
  // Seat threads live in the environment of the discussion that opened them.
  const environment = threadKey.slice(0, threadKey.indexOf(":") + 1);
  const answering = threads.filter(
    (thread) =>
      members.has(thread.id) &&
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)).startsWith(environment),
  );
  const running = answering.some(
    (thread) =>
      (thread.latestRun !== null && ACTIVE_RUN_STATUSES.has(thread.latestRun.status)) ||
      (thread.pendingBackgroundTasks?.length ?? 0) > 0,
  );
  const done = !running && answering.some((thread) => thread.latestRun !== null);
  return (
    <span className="inline-flex shrink-0 flex-col items-center leading-none">
      <MessagesSquareIcon aria-hidden className="size-3" />
      {running ? (
        <span role="status" className="mt-0.5 flex items-center gap-1 font-medium text-3xs">
          <span
            aria-hidden
            className="size-1.5 rounded-full bg-primary motion-safe:animate-status-pulse"
          />
          {m(msg({ context: "Duo answers of one discussion" })`Running`)}
        </span>
      ) : done ? (
        <span
          role="status"
          className="mt-0.5 flex items-center gap-0.5 font-medium text-3xs text-success-foreground"
        >
          <CheckIcon aria-hidden className="size-2.5" />
          {m(msg({ context: "Duo answers of one discussion" })`Done`)}
        </span>
      ) : null}
    </span>
  );
}
