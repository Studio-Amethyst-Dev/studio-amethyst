import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT, useLocale } from "gt-react";
import { useEffect, useState } from "react";

import { useQuietThreadProjection } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSaverStore } from "../claudeSaver/saver";
import { useBudgets } from "./budget";
import { cacheSaving, costUsd, type Rate, runUsage } from "./calc";
import { type LedgerEntry, useLedger } from "./ledger";

/** Official prices of the models named, asked once for each new set. */
function useModelRates(environmentId: EnvironmentId, models: ReadonlyArray<string>) {
  const fetchRates = useAtomCommand(serverEnvironment.studioModelRates, { reportFailure: false });
  const [rates, setRates] = useState<Readonly<Record<string, Rate>>>({});
  const wanted = [...new Set(models)].toSorted().slice(0, 100).join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the price table from the environment
  useEffect(() => {
    if (wanted === "") return;
    let cancelled = false;
    void fetchRates({ environmentId, input: { models: wanted.split("\n") } }).then((result) => {
      if (cancelled || result._tag !== "Success") return;
      setRates(Object.fromEntries(result.value.rates.map((rate) => [rate.model, rate])));
    });
    return () => {
      cancelled = true;
    };
  }, [environmentId, wanted, fetchRates]);
  return rates;
}

/** Last reply, discussion and since opening, at official prices, with what was spared. */
export function CostCounters({
  environmentId,
  threadRef,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { currency, eurPerUsd } = useBudgets();
  const projection = useQuietThreadProjection(threadRef)?.projection;
  const ledger = useLedger((state) => state.runs);
  const [saver] = useSaverStore();
  const session: LedgerEntry[] = (projection?.runs ?? []).map((run) => ({
    model: run.modelSelection.model,
    usage: runUsage(projection!, run.id),
  }));
  const last = session.findLast((entry) => entry.usage.input + entry.usage.output > 0);
  const sinceOpen = Object.values(ledger);
  const rates = useModelRates(
    environmentId,
    [...session, ...sinceOpen].map((entry) => entry.model),
  );

  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 3,
  });
  const number = new Intl.NumberFormat(locale);
  // A reply without a published price leaves the total unknown rather than too low.
  const total = (entries: ReadonlyArray<LedgerEntry>) => {
    let usd = 0;
    for (const { model, usage } of entries) {
      if (usage.input + usage.output === 0) continue;
      const rate = rates[model];
      if (!rate) return "?";
      usd += costUsd(usage, rate);
    }
    return money.format(usd * eurPerUsd);
  };
  const cache = session.reduce(
    (sum, { model, usage }) => {
      const rate = rates[model];
      if (!rate) return sum;
      const spared = cacheSaving(usage, rate);
      return { usd: sum.usd + spared.usd, tokens: sum.tokens + spared.tokens };
    },
    { usd: 0, tokens: 0 },
  );
  // A summary can cost more than it has spared yet: that is no saving, not a negative one.
  const studio = Math.max(0, threadRef ? (saver.saved[scopedThreadKey(threadRef)] ?? 0) : 0);

  return (
    <span data-feature="cost-counters" className="flex flex-col gap-0.5 tabular-nums">
      <span>{gt`Last message: ${{ cost: total(last ? [last] : []) }}`}</span>
      <span>{gt`Discussion: ${{ cost: total(session) }}`}</span>
      <span>{gt`Since opening: ${{ cost: total(sinceOpen) }}`}</span>
      <span className="text-success-foreground">
        {gt`Saved: ~${{ tokens: number.format(Math.max(0, studio + cache.tokens)) }} tokens (Studio ${{ studio: number.format(studio) }} · provider cache ${{ cache: number.format(cache.tokens) }}, ${{ money: money.format(Math.max(0, cache.usd * eurPerUsd)) }})`}
      </span>
    </span>
  );
}
