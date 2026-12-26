import { useAtomValue } from "@effect/atom-react";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { Link, useLocation } from "@tanstack/react-router";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { tickTextContent } from "../../lib/tickTextContent";
import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { useQuietThreadShells } from "../../state/entities";
import { primaryServerProvidersAtom } from "../../state/server";
import { isThreadRoutePathname } from "../../threadRoutes";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { type AccountBudget, BUDGET_CYCLES, type BudgetCycle, useBudgets } from "./budget";
import { useAccountUsage } from "./useAccountUsage";

type Budgets = ReturnType<typeof useBudgets>;

function useFormats() {
  const locale = useLocale();
  return {
    euros: new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }),
    number: new Intl.NumberFormat(locale),
    date: new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }),
  };
}

function Countdown({ untilMs }: { readonly untilMs: number }) {
  const locale = useLocale();
  const dayFormat = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "day",
    unitDisplay: "narrow",
  });
  const format = (nowMs: number) => {
    const total = Math.max(0, Math.floor((untilMs - nowMs) / 1000));
    const two = (value: number) => String(value).padStart(2, "0");
    const days = Math.floor(total / 86_400);
    const clock = `${two(Math.floor(total / 3600) % 24)}:${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
    return days > 0 ? `${dayFormat.format(days)} ${clock}` : clock;
  };
  return <span className="tabular-nums" ref={tickTextContent(format, true)} />;
}

function Gauge({ used, label }: { readonly used: number; readonly label: string }) {
  const percent = Math.min(100, Math.max(0, used * 100));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** A number field where empty means "not set". */
function NumberField(props: {
  readonly label: string;
  readonly value: number | undefined;
  readonly placeholder?: string | undefined;
  readonly onCommit: (value: number | undefined) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-muted-foreground text-xs">
      {props.label}
      <Input
        size="sm"
        type="number"
        min={0}
        step="any"
        inputMode="decimal"
        value={props.value ?? ""}
        placeholder={props.placeholder}
        onChange={(event) => {
          const value = event.target.valueAsNumber;
          props.onCommit(Number.isFinite(value) && value >= 0 ? value : undefined);
        }}
      />
    </label>
  );
}

const toLocalInput = (ms: number) =>
  new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function AccountRow(props: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly budgets: Budgets;
}) {
  const gt = useGT();
  const formats = useFormats();
  const { entry, budgets } = props;
  const budget = budgets.budgetFor(entry.instanceId);
  const usage = useAccountUsage(entry, props.entries, budget, budgets.eurPerUsd);
  const set = (patch: Partial<AccountBudget>) => budgets.setBudget(entry.instanceId, patch);
  const cycleLabels: Record<BudgetCycle, string> = {
    "5h": gt`5 hours`,
    daily: gt`Daily`,
    weekly: gt`Weekly`,
    monthly: gt`Monthly`,
    custom: gt`Custom date`,
  };
  const driverName = PROVIDER_DISPLAY_NAMES[entry.driverKind] ?? entry.driverKind;
  const rate = (value: number | null) => (value === null ? "0.00" : value.toFixed(2));
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <h3 className="flex items-center gap-2 font-medium text-sm">
        <ProviderInstanceIcon
          driverKind={entry.driverKind}
          displayName={entry.displayName}
          accentColor={entry.accentColor}
          className="size-4"
        />
        {driverName === entry.displayName ? driverName : `${driverName} · ${entry.displayName}`}
      </h3>
      {usage.measured ? (
        <>
          <p className="text-sm tabular-nums">
            {gt`Used: ${{ used: formats.euros.format(usage.spentEur) }}`}
            {" · "}
            {budget.budgetEur === undefined
              ? gt`No budget set`
              : gt`Remaining: ${{ remaining: formats.euros.format(budget.budgetEur - usage.spentEur) }}`}
          </p>
          {budget.budgetEur ? (
            <Gauge used={usage.spentEur / budget.budgetEur} label={gt`Budget used`} />
          ) : null}
          <p className="text-sm tabular-nums">
            {gt`Tokens used: ${{ used: formats.number.format(usage.totalTokens) }}`}
            {budget.tokenCap === undefined
              ? ""
              : ` · ${gt`Remaining: ${{ remaining: formats.number.format(Math.max(0, budget.tokenCap - usage.totalTokens)) }}`}`}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground text-xs">{gt`T3 Code records no usage for this agent.`}</p>
      )}
      <p className="text-muted-foreground text-xs">
        {usage.period.resetMs === null ? (
          gt`No next reset. Set a date.`
        ) : (
          <>
            {gt`Resets on ${{ date: formats.date.format(usage.period.resetMs) }}`} ·{" "}
            <Countdown untilMs={usage.period.resetMs} />
          </>
        )}
      </p>
      {entry.snapshot.usageLimits?.windows.map((limit) => (
        <p key={limit.id} className="text-muted-foreground text-xs">
          {gt`Provider limit (${{ label: limit.label }}): ${{ percent: Math.round(limit.usedPercent) }}% used`}
          {limit.resetsAt
            ? ` · ${gt`Resets on ${{ date: formats.date.format(new Date(limit.resetsAt)) }}`}`
            : ""}
        </p>
      ))}
      {usage.needsAccess ? (
        <Link to="/usage" className="text-primary text-xs underline">
          {gt`Allow usage access to count this account`}
        </Link>
      ) : null}
      {usage.shared ? (
        <p className="text-muted-foreground text-xs">
          {gt`These figures are shared with another account using the same folder.`}
        </p>
      ) : null}
      {usage.unpriced ? (
        <p className="text-warning-foreground text-xs">
          {gt`Some models have no known price. Set the rates below.`}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <NumberField
          label={gt`Budget (€)`}
          value={budget.budgetEur}
          onCommit={(budgetEur) => set({ budgetEur })}
        />
        <NumberField
          label={gt`Token limit`}
          value={budget.tokenCap}
          onCommit={(tokenCap) => set({ tokenCap })}
        />
        <NumberField
          label={gt`Input € / M tokens`}
          value={budget.inputEurPerM}
          placeholder={rate(usage.autoInput)}
          onCommit={(inputEurPerM) => set({ inputEurPerM })}
        />
        <NumberField
          label={gt`Output € / M tokens`}
          value={budget.outputEurPerM}
          placeholder={rate(usage.autoOutput)}
          onCommit={(outputEurPerM) => set({ outputEurPerM })}
        />
      </div>
      <div role="group" aria-label={gt`Reset cycle`} className="flex flex-wrap items-center gap-1">
        {BUDGET_CYCLES.map((cycle) => (
          <Button
            key={cycle}
            type="button"
            size="xs"
            variant={budget.cycle === cycle ? "secondary" : "ghost"}
            aria-pressed={budget.cycle === cycle}
            onClick={() =>
              set({
                cycle,
                anchorMs: cycle === "custom" || cycle === "5h" ? Date.now() : undefined,
              })
            }
          >
            {cycleLabels[cycle]}
          </Button>
        ))}
        {budget.cycle === "custom" ? (
          <Input
            size="sm"
            type="datetime-local"
            aria-label={gt`Reset date and time`}
            value={budget.customResetMs === undefined ? "" : toLocalInput(budget.customResetMs)}
            onChange={(event) => {
              const ms = Date.parse(event.target.value);
              if (Number.isFinite(ms)) set({ customResetMs: ms, anchorMs: Date.now() });
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

/** The account the open thread sends with, else the last one picked. */
function useActiveEntry(entries: ReadonlyArray<ProviderInstanceEntry>) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const threads = useQuietThreadShells();
  const thread = threads.find((entry) =>
    isThreadRoutePathname(pathname, { environmentId: entry.environmentId, threadId: entry.id }),
  );
  const draftKey = pathname.startsWith("/draft/") ? pathname.slice("/draft/".length) : null;
  const picked = useComposerDraftStore(
    (store) =>
      (draftKey ? store.draftsByThreadKey[draftKey]?.activeProvider : null) ??
      store.stickyActiveProvider,
  );
  const id = thread?.modelSelection.instanceId ?? picked;
  return entries.find((entry) => entry.instanceId === id) ?? entries[0];
}

function Summary(props: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly budgets: Budgets;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const formats = useFormats();
  const budget = props.budgets.budgetFor(props.entry.instanceId);
  const usage = useAccountUsage(props.entry, props.entries, budget, props.budgets.eurPerUsd);
  return (
    <button
      type="button"
      data-quota-card=""
      onClick={() => {
        usage.refresh();
        props.onOpen();
      }}
      className="mx-2 mb-2 flex shrink-0 flex-col gap-1 rounded-lg border bg-card px-2.5 py-2 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="truncate font-medium">{props.entry.displayName}</span>
      <Gauge
        used={budget.budgetEur ? usage.spentEur / budget.budgetEur : 0}
        label={gt`Budget used`}
      />
      <span className="tabular-nums">
        {budget.budgetEur === undefined
          ? gt`Used: ${{ used: formats.euros.format(usage.spentEur) }}`
          : gt`Remaining: ${{ remaining: formats.euros.format(budget.budgetEur - usage.spentEur) }}`}
      </span>
      {usage.period.resetMs === null ? null : (
        <span className="text-muted-foreground">
          {gt`Resets on ${{ date: formats.date.format(usage.period.resetMs) }}`}
        </span>
      )}
    </button>
  );
}

export function QuotaCard() {
  const gt = useGT();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const entries = deriveProviderInstanceEntries(providers).filter((entry) => entry.enabled);
  const budgets = useBudgets();
  const active = useActiveEntry(entries);
  const [open, setOpen] = useState(false);
  if (!active) return null;
  return (
    <>
      <Summary
        key={active.instanceId}
        entry={active}
        entries={entries}
        budgets={budgets}
        onOpen={() => setOpen(true)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{gt`Quotas and budget`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              {open
                ? entries.map((entry) => (
                    <AccountRow
                      key={entry.instanceId}
                      entry={entry}
                      entries={entries}
                      budgets={budgets}
                    />
                  ))
                : null}
              <div className="max-w-48">
                <NumberField
                  label={gt`Euros per US dollar`}
                  value={budgets.eurPerUsd}
                  onCommit={(value) => value !== undefined && budgets.setEurPerUsd(value)}
                />
              </div>
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
