import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { Link, useLocation } from "@tanstack/react-router";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { tickTextContent } from "../../lib/tickTextContent";
import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../../providerInstances";
import { useQuietThreadShells } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import {
  primaryServerProvidersAtom,
  primaryServerSettingsAtom,
  serverEnvironment,
} from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { isThreadRoutePathname } from "../../threadRoutes";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Button } from "../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { useAccountName } from "../claudeAccounts/names";
import { AccountName } from "../claudeAccounts/RenameAccount";
import { type Billing, billingOf, defaultMonthlyEur } from "./billing";
import { type AccountBudget, BUDGET_CYCLES, type BudgetCycle, useBudgets } from "./budget";
import { liveUsedPercent, windowBudget } from "./impact";
import { type LiveUsage, useLiveUsage } from "./live";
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

/** How the account is paid, and the monthly price to show for a plan. */
function useBilling(entry: ProviderInstanceEntry, budget: AccountBudget) {
  const instances = useAtomValue(primaryServerSettingsAtom).providerInstances;
  const limits = entry.snapshot.usageLimits;
  const billing = billingOf(
    entry.snapshot.auth,
    instances[entry.instanceId],
    (limits?.windows.length ?? 0) > 0,
  );
  const monthlyEur =
    budget.monthlyEur ??
    (billing === "local" ? 0 : defaultMonthlyEur(entry.driverKind, entry.snapshot.auth.type));
  return { billing, monthlyEur, limits };
}

function BillingBadge({ billing }: { readonly billing: Billing }) {
  const gt = useGT();
  const labels: Record<Billing, string> = {
    subscription: gt`Active subscription`,
    api: gt`Pay-per-use API key`,
    local: gt`Free local model`,
    unknown: gt`Billing not detected`,
  };
  return (
    <span className="shrink-0 rounded-full bg-primary/25 px-2 py-0.5 text-xs">
      {labels[billing]}
    </span>
  );
}

/** One of the provider's own limit windows, as the Usage page reports it. */
function LimitWindow({
  window,
  usedPercent = window.usedPercent,
}: {
  readonly window: ServerProviderUsageWindow;
  /** Above the provider's figure while replies it has not counted yet are being written. */
  readonly usedPercent?: number;
}) {
  const gt = useGT();
  const formats = useFormats();
  const used = Math.round(usedPercent);
  const resetMs = window.resetsAt ? Date.parse(window.resetsAt) : null;
  const kinds: Record<ServerProviderUsageWindow["kind"], string> = {
    session: gt`5 hours`,
    weekly: gt`Weekly`,
    monthly: gt`Monthly`,
    other: window.label,
  };
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap justify-between gap-x-2 text-xs tabular-nums">
        <span className="font-medium">
          {window.kind === "other" || window.label === kinds[window.kind]
            ? window.label
            : `${kinds[window.kind]} · ${window.label}`}
        </span>
        <span>
          {usedPercent > window.usedPercent ? "~" : ""}
          {gt`${{ used }}% used · ${{ left: 100 - used }}% left`}
        </span>
      </p>
      <Gauge used={usedPercent / 100} label={window.label} />
      <p className="text-muted-foreground text-xs">
        {resetMs === null ? (
          gt`Reset time not given by the provider`
        ) : (
          <>
            {gt`Resets on ${{ date: formats.date.format(resetMs) }}`} ·{" "}
            <Countdown untilMs={resetMs} />
          </>
        )}
      </p>
    </div>
  );
}

interface WindowOfAccount {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly window: ServerProviderUsageWindow;
}

/** A limit window that fills while this account is answering. */
function AccountWindow(props: WindowOfAccount) {
  const live = useLiveUsage(props.entry.instanceId);
  return live?.start[props.window.id] ? (
    <FillingWindow {...props} live={live} />
  ) : (
    <LimitWindow window={props.window} />
  );
}

function FillingWindow({ entry, entries, window, live }: WindowOfAccount & { live: LiveUsage }) {
  const { eurPerUsd } = useBudgets();
  const usage = useAccountUsage(entry, entries, windowBudget(window, live.startMs), eurPerUsd);
  return (
    <LimitWindow
      window={window}
      usedPercent={liveUsedPercent({
        officialPercent: window.usedPercent,
        startPercent: live.start[window.id]!.percent,
        liveTokens: Object.values(live.runs).reduce((sum, tokens) => sum + tokens, 0),
        recordedTokens: usage.weightedTokens,
      })}
    />
  );
}

const WINDOW_ORDER = { session: 0, weekly: 1, monthly: 2, other: 3 };

function AccountRow(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly budgets: Budgets;
}) {
  const gt = useGT();
  const formats = useFormats();
  const { entry, budgets } = props;
  const budget = budgets.budgetFor(entry.instanceId);
  const usage = useAccountUsage(entry, props.entries, budget, budgets.eurPerUsd);
  const { billing, monthlyEur, limits } = useBilling(entry, budget);
  const set = (patch: Partial<AccountBudget>) => budgets.setBudget(entry.instanceId, patch);
  const cycleLabels: Record<BudgetCycle, string> = {
    "5h": gt`5 hours`,
    daily: gt`Daily`,
    weekly: gt`Weekly`,
    monthly: gt`Monthly`,
    custom: gt`Custom date`,
  };
  const windows = limits?.windows ?? [];
  const perUse = billing === "api" || billing === "unknown";
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2 font-medium text-sm">
        <ProviderInstanceIcon
          driverKind={entry.driverKind}
          displayName={entry.displayName}
          accentColor={entry.accentColor}
          className="size-4"
        />
        <AccountName environmentId={props.environmentId} entry={entry} entries={props.entries} />
        <BillingBadge billing={billing} />
      </div>
      {perUse ? null : (
        <div className="max-w-56">
          <NumberField
            label={gt`Monthly price (€)`}
            value={monthlyEur}
            placeholder={gt`Not set`}
            onCommit={(value) => set({ monthlyEur: value })}
          />
        </div>
      )}
      {windows.map((window) => (
        <AccountWindow key={window.id} entry={entry} entries={props.entries} window={window} />
      ))}
      {limits?.needsUsageAccess ? (
        <Link to="/usage" className="text-primary text-xs underline">
          {gt`Allow usage access to read this account's limits`}
        </Link>
      ) : windows.length === 0 && billing === "subscription" ? (
        <p className="text-muted-foreground text-xs">
          {limits?.unavailable?.message ?? gt`The provider reports no limit for this account yet.`}
        </p>
      ) : null}
      {!perUse ? null : (
        <>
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
              <p className="text-muted-foreground text-xs tabular-nums">
                {gt`Tokens used: ${{ used: formats.number.format(usage.totalTokens) }}`}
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
                {gt`Budget resets on ${{ date: formats.date.format(usage.period.resetMs) }}`} ·{" "}
                <Countdown untilMs={usage.period.resetMs} />
              </>
            )}
          </p>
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
              {gt`Some models have no known price. Set it on the Usage page.`}
            </p>
          ) : null}
          <div className="max-w-56">
            <NumberField
              label={gt`Budget (€)`}
              value={budget.budgetEur}
              onCommit={(budgetEur) => set({ budgetEur })}
            />
          </div>
          <div
            role="group"
            aria-label={gt`Reset cycle`}
            className="flex flex-wrap items-center gap-1"
          >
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
        </>
      )}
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
  const accountName = useAccountName();
  const budget = props.budgets.budgetFor(props.entry.instanceId);
  const usage = useAccountUsage(props.entry, props.entries, budget, props.budgets.eurPerUsd);
  const { billing, monthlyEur, limits } = useBilling(props.entry, budget);
  const perUse = billing === "api" || billing === "unknown";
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
      <span className="flex items-center gap-1.5">
        <ProviderInstanceIcon
          driverKind={props.entry.driverKind}
          displayName={props.entry.displayName}
          accentColor={props.entry.accentColor}
          accountName={accountName(props.entry, props.entries)}
          className="size-3.5"
        />
        <span className="truncate font-medium">{accountName(props.entry, props.entries)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-1">
        <BillingBadge billing={billing} />
        {!perUse && monthlyEur !== undefined ? (
          <span className="tabular-nums">
            {gt`${{ price: formats.euros.format(monthlyEur) }} / month`}
          </span>
        ) : null}
      </span>
      {limits?.windows
        .toSorted((left, right) => WINDOW_ORDER[left.kind] - WINDOW_ORDER[right.kind])
        .slice(0, 2)
        .map((window) => (
          <AccountWindow
            key={window.id}
            entry={props.entry}
            entries={props.entries}
            window={window}
          />
        ))}
      {perUse ? (
        <>
          {budget.budgetEur ? (
            <Gauge used={usage.spentEur / budget.budgetEur} label={gt`Budget used`} />
          ) : null}
          <span className="tabular-nums">
            {gt`Used: ${{ used: formats.euros.format(usage.spentEur) }}`}
            {budget.budgetEur === undefined
              ? ""
              : ` · ${gt`Remaining: ${{ remaining: formats.euros.format(budget.budgetEur - usage.spentEur) }}`}`}
          </span>
        </>
      ) : null}
    </button>
  );
}

function QuotaCardModule() {
  const gt = useGT();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const entries = deriveProviderInstanceEntries(providers).filter((entry) => entry.enabled);
  const budgets = useBudgets();
  const active = useActiveEntry(entries);
  const [open, setOpen] = useState(false);
  const environmentId = usePrimaryEnvironmentId();
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  if (!active || environmentId === null) return null;
  return (
    <div data-feature="quota">
      <Summary
        key={active.instanceId}
        entry={active}
        entries={entries}
        budgets={budgets}
        onOpen={() => {
          setOpen(true);
          // The same refresh as the Usage page's, so both show the same limits.
          void refreshUsageLimits(
            environmentId,
            () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: true } }),
            false,
          );
        }}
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
                      environmentId={environmentId}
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
    </div>
  );
}

export const QuotaCard = studioModule("QuotaCard", QuotaCardModule);
