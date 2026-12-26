import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import { useGT, useLocale } from "gt-react";
import { createContext, use, useEffect } from "react";
import { createPortal } from "react-dom";

import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useQuietThreadProjection } from "../../state/entities";
import { useReplyDurations } from "./timing";

/** The strip above the prompt where the estimate is drawn. */
export const EstimateSlotContext = createContext<HTMLElement | null>(null);

export function EstimateBar(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly draftTarget: ScopedThreadRef | DraftId | null;
  readonly model: string;
}) {
  const gt = useGT();
  const locale = useLocale();
  const slot = use(EstimateSlotContext);
  const promptLength = useComposerDraftStore((store) =>
    props.draftTarget ? (store.getComposerDraft(props.draftTarget)?.prompt.length ?? 0) : 0,
  );
  const projection = useQuietThreadProjection(props.threadRef)?.projection;
  const [durations, setDurations] = useReplyDurations();

  const context = projection?.providerTurns.findLast((turn) => turn.tokenUsage)?.tokenUsage;
  // Roughly four characters a token; the context is what the last turn reported.
  const tokens = Math.ceil(promptLength / 4) + (context?.usedTokens ?? 0);

  const times = (projection?.runs ?? []).flatMap((run) =>
    run.modelSelection.model === props.model &&
    run.status === "completed" &&
    run.startedAt &&
    run.completedAt
      ? [DateTime.toEpochMillis(run.completedAt) - DateTime.toEpochMillis(run.startedAt)]
      : [],
  );
  const measured =
    times.length > 0 ? Math.round(times.reduce((sum, time) => sum + time, 0) / times.length) : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- remembers the measured average in localStorage for new threads
  useEffect(() => {
    if (measured !== null && durations[props.model] !== measured) {
      setDurations((current) => ({ ...current, [props.model]: measured }));
    }
  }, [measured, durations, props.model, setDurations]);

  if (!slot) return null;
  const expected = measured ?? durations[props.model];
  return createPortal(
    <p className="pointer-events-auto flex justify-end gap-3 px-3 pb-1 text-muted-foreground text-xs tabular-nums">
      <span>{gt`~${{ tokens: new Intl.NumberFormat(locale).format(tokens) }} tokens`}</span>
      <span>
        {expected === undefined
          ? gt`Response time unknown`
          : gt`~${{ seconds: Math.max(1, Math.round(expected / 1000)) }} s`}
      </span>
    </p>,
    slot,
  );
}
