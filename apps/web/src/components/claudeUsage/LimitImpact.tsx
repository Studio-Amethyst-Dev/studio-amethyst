import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { useGT, useLocale } from "gt-react";
import { useEffect, useState } from "react";

import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { primaryServerProvidersAtom } from "../../state/server";
import { addLog } from "../../studioLogs";
import { playAlertSound } from "../claudeNotice/store";
import { useBudgets } from "./budget";
import { calibratedRatio, readCalibration, settle, updateCalibration } from "./calibration";
import { backendForDriver, modelWeight, sessionUnits } from "./engine";
import { limitImpact, requestWindow, windowBudget } from "./impact";
import { detectPlan, indicativeCapacity, PLANS } from "./plans";
import { useAccountUsage } from "./useAccountUsage";

interface Request {
  /** One alert per request. */
  readonly id: string;
  readonly model: string;
  /** Tokens sent, resent history already counted for little. */
  readonly input: number;
  /** Thinking and reply expected. */
  readonly generated: number;
  /** A model on this machine spends no allowance. */
  readonly local?: boolean;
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
  const units = sessionUnits({
    input: request.input,
    generated: request.generated,
    weight: modelWeight(backendForDriver(entry.driverKind), request.model),
  });
  const session = window?.kind === "session";
  // What past turns taught about this account wins over the window's recorded usage.
  const learned = session
    ? calibratedRatio(readCalibration(), entry.instanceId, request.model)
    : undefined;
  // Nothing recorded yet: the plan's indicative size stands in.
  const plan =
    PLANS[entry.driverKind]?.find((item) => item.id === budget.planId) ??
    detectPlan(entry.driverKind, entry.snapshot.auth);
  const fallbackTokens =
    session && plan && plan.capacity > 0 && usage.units === 0
      ? indicativeCapacity(plan, "session")
      : 0;
  const impact = request.local
    ? null
    : usedPercent === undefined
      ? null
      : learned === undefined
        ? fallbackTokens > 0
          ? limitImpact({
              requestTokens: units,
              usedPercent: 100,
              recordedTokens: fallbackTokens,
            })
          : limitImpact({ requestTokens: units, usedPercent, recordedTokens: usage.units })
        : {
            percent: units * learned,
            left: Math.max(0, 100 - usedPercent),
            exceeds: usedPercent >= 100 || units * learned > 100 - usedPercent,
          };
  const resetsAt = window?.resetsAt;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stores what the provider's new percentage teaches, in localStorage
  useEffect(() => {
    if (!session || usedPercent === undefined) return;
    updateCalibration((state) => settle(state, entry.instanceId, { usedPercent, resetsAt }));
  }, [session, usedPercent, resetsAt, entry.instanceId]);
  const exceeds = impact?.exceeds === true;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- plays a sound, once for each request over the limit
  useEffect(() => {
    if (!exceeds) return;
    playAlertSound(request.id);
    addLog({
      key: `limit:${entry.instanceId}:${request.id}`,
      // English on purpose, as every log.
      // oxlint-disable-next-line t3code/no-untranslated-copy -- log text
      summary: `A request is larger than what is left of the limit of "${entry.instanceId}".`,
      fix: "Shorten the request, pick a lighter model or reasoning level, or wait for the limit to reset.",
      details: [
        "Source: session alert",
        `Connector: ${entry.instanceId}`,
        `Model: ${request.model}`,
        `Tokens sent: ${request.input}`,
        `Tokens expected back: ${request.generated}`,
        `Window used: ${usedPercent ?? "?"} %`,
      ].join("\n"),
    });
  }, [
    exceeds,
    request.id,
    request.model,
    request.input,
    request.generated,
    usedPercent,
    entry.instanceId,
  ]);

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const percent =
    impact?.percent == null
      ? null
      : impact.percent < 0.1
        ? `< ${number.format(0.1)}`
        : `~${number.format(impact.percent)}`;
  if (request.local) return <span>{gt`Session impact: 0 % (local, unlimited)`}</span>;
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
