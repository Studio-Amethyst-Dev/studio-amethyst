import { useSyncExternalStore } from "react";

import type { DraftId } from "../../composerDraftStore";

/** The draft the project page asked to send as soon as its composer can. */
let pending: DraftId | null = null;
const listeners = new Set<() => void>();

export function setQuickStart(draftId: DraftId | null): void {
  pending = draftId;
  for (const listener of listeners) listener();
}

export const useQuickStart = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
    () => null,
  );
