import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { useGT, useLocale } from "gt-react";
import { useEffect, useState } from "react";

import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { playAlertSound } from "../claudeNotice/store";
import { useBudgets } from "./budget";
import { limitImpact, requestWindow, windowBudget } from "./impact";
import { useAccountUsage } from "./useAccountUsage";

interface Request {
  /** One alert per request. */
  readonly id: string;
  readonly tokens: number;
}

/** What a request takes out of the account's limit, or of its budget for an API key. */
function LimitImpactModule({
  instanceId,
  request,
}: {
  readonly instanceId: string | undefined;
  readonly request: Request;
}) {
  const providers = useAtomValue(primaryServerProvidersAtom);
  const entries = deriveProviderInstanceEntries(providers);
  const entry = entries.find((candidate) => candidate.instanceId === instanceId);
  if (!entry) return null;
  return <Measured key={entry.instanceId} entry={entry} entries={entries} request={request} />;
}

function Measured({
  entry,
  entries,
  request,
}: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly request: Request;
}) {
  const gt = useGT();
  const locale = useLocale();
  const budgets = useBudgets();
  const budget = budgets.budgetFor(entry.instanceId);
  const window = requestWindow(entry.snapshot.usageLimits?.windows ?? []);
  const [openedAt] = useState(() => Date.now());
  const usage = useAccountUsage(
    entry,
    entries,
    window ? windowBudget(window, openedAt) : budget,
    budgets.eurPerUsd,
  );
  const usedPercent =
    window?.usedPercent ??
    (budget.budgetEur ? (usage.spentEur / budget.budgetEur) * 100 : undefined);
  const impact =
    usedPercent === undefined
      ? null
      : limitImpact({
          requestTokens: request.tokens,
          usedPercent,
          recordedTokens: usage.weightedTokens,
        });
  const exceeds = impact?.exceeds === true;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plays a sound, once for each request over the limit
  useEffect(() => {
    if (exceeds) playAlertSound(request.id);
  }, [exceeds, request.id]);

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const percent =
    impact?.percent == null
      ? null
      : impact.percent < 0.1
        ? `< ${number.format(0.1)}`
        : `~${number.format(impact.percent)}`;
  const session = window?.kind === "session";
  if (!impact?.exceeds) {
    return (
      <span>
        {percent === null
          ? session
            ? gt`Session impact: unknown`
            : gt`Limit impact: unknown`
          : session
            ? gt`Session impact: ${{ percent }} %`
            : gt`Limit impact: ${{ percent }} %`}
      </span>
    );
  }
  return (
    <span role="alert" data-limit-exceeded="" className="font-medium">
      {percent === null
        ? session
          ? gt`⚠️ No session limit left on this account`
          : gt`⚠️ No limit left on this account`
        : session
          ? gt`⚠️ Over the session limit: ${{ percent }} % needed for ${{ left: number.format(impact.left) }} % left`
          : gt`⚠️ Over the remaining limit: ${{ percent }} % needed for ${{ left: number.format(impact.left) }} % left`}
    </span>
  );
}

export const LimitImpact = studioModule("LimitImpact", LimitImpactModule);
