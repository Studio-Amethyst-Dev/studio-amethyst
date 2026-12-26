import { composerDraftHasUserContent, type useComposerDraftStore } from "../../composerDraftStore";

/**
 * The unsent drafts worth listing. Keys only: `useShallow` compares items by identity, so an
 * object built here would differ on every read and re-render the sidebar without end.
 */
export function selectListedDraftKeys(
  store: Pick<
    ReturnType<typeof useComposerDraftStore.getState>,
    "draftThreadsByThreadKey" | "draftsByThreadKey"
  >,
): string[] {
  return Object.entries(store.draftThreadsByThreadKey).flatMap(([key, session]) =>
    session.promotedTo == null && composerDraftHasUserContent(store.draftsByThreadKey[key])
      ? [key]
      : [],
  );
}
