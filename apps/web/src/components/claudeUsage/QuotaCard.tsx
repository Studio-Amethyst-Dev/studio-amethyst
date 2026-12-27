import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { Link, useLocation } from "@tanstack/react-router";
import { useGT, useLocale } from "gt-react";
import { useEffect, useEffectEvent, useState } from "react";
import { RefreshCwIcon } from "lucide-react";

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
import { type Billing, billingOf } from "./billing";
import { CostCounters } from "./Costs";
import {
  CURRENCIES,
  type Currency,
  detectPlan,
  indicativeCapacity,
  type Plan,
  PLANS,
  planPrice,
} from "./plans";
import { type AccountBudget, BUDGET_CYCLES, type BudgetCycle, useBudgets } from "./budget";
import { liveUsedPercent, windowBudget } from "./impact";
import { type LiveUsage, useLiveUsage } from "./live";
import { useAccountUsage } from "./useAccountUsage";

type Budgets = ReturnType<typeof useBudgets>;

function useFormats() {
  const locale = useLocale();
  const { currency } = useBudgets();
  return {
    money: new Intl.NumberFormat(locale, { style: "currency", currency }),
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

/** How the account is paid, on which plan, and what it really costs a month. */
function useBilling(entry: ProviderInstanceEntry, budget: AccountBudget) {
  const instances = useAtomValue(primaryServerSettingsAtom).providerInstances;
  const { currency, eurPerUsd } = useBudgets();
  const limits = entry.snapshot.usageLimits;
  const billing = billingOf(
    entry.snapshot.auth,
    instances[entry.instanceId],
    (limits?.windows.length ?? 0) > 0,
  );
  const plans = PLANS[entry.driverKind] ?? [];
  const detected = detectPlan(entry.driverKind, entry.snapshot.auth);
  const plan: Plan | null = plans.find((item) => item.id === budget.planId) ?? detected;
  const listPrice = plan ? planPrice(plan, currency, eurPerUsd) : undefined;
  const monthly = budget.monthlyEur ?? (billing === "local" ? 0 : listPrice);
  return { billing, monthly, listPrice, plan, plans, detected, limits };
}

/** What the plan's windows roughly hold, measured from real use when there is some. */
function Capacity({
  entry,
  entries,
  window,
  plan,
}: WindowOfAccount & { readonly plan: Plan | null }) {
  const gt = useGT();
  const formats = useFormats();
  const { eurPerUsd } = useBudgets();
  const [openedAt] = useState(() => Date.now());
  const usage = useAccountUsage(entry, entries, windowBudget(window, openedAt), eurPerUsd);
  const measured =
    window.usedPercent >= 3 && usage.weightedTokens > 0
      ? Math.round((usage.weightedTokens * 100) / window.usedPercent)
      : null;
  if (window.kind !== "session" && window.kind !== "weekly") return null;
  const indicative = plan && measured === null ? indicativeCapacity(plan, window.kind) : null;
  const tokens = formats.number.format(measured ?? indicative ?? 0);
  if (measured === null && indicative === null) return null;
  return (
    <p className="text-muted-foreground text-xs tabular-nums">
      {measured === null
        ? gt`Indicative capacity for this plan: ~${{ tokens }} tokens`
        : gt`Measured capacity: ~${{ tokens }} tokens`}
    </p>
  );
}

/** How much the month's use would have cost at API prices, against the plan's price. */
function PlanValue({
  entry,
  entries,
  monthly,
}: {
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly monthly: number;
}) {
  const gt = useGT();
  const formats = useFormats();
  const { eurPerUsd } = useBudgets();
  const usage = useAccountUsage(entry, entries, { cycle: "monthly" }, eurPerUsd);
  if (!usage.measured || monthly <= 0) return null;
  const ratio = formats.number.format(Math.round((usage.spentEur / monthly) * 10) / 10);
  return (
    <p className="text-xs tabular-nums">
      {gt`Value this month: ${{ value: formats.money.format(usage.spentEur) }} at API prices, ×${{ ratio }} the price paid`}
    </p>
  );
}

/** The balance of an API account: asked to the service, or typed and counted down. */
function ApiBalance({
  environmentId,
  entry,
  entries,
  compact = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  /** Without the field to type a balance, which the dialog holds. */
  readonly compact?: boolean;
}) {
  const gt = useGT();
  const formats = useFormats();
  const budgets = useBudgets();
  const budget = budgets.budgetFor(entry.instanceId);
  const typed = budget.balance;
  const today = useAccountUsage(entry, entries, { cycle: "daily" }, budgets.eurPerUsd);
  const since = useAccountUsage(
    entry,
    entries,
    typed
      ? { cycle: "custom", anchorMs: typed.atMs, customResetMs: 8_640_000_000_000 }
      : { cycle: "daily" },
    budgets.eurPerUsd,
  );
  const fetchBalance = useAtomCommand(serverEnvironment.studioApiBalance, { reportFailure: false });
  const [request, setRequest] = useState(0);
  const [answer, setAnswer] = useState<{
    readonly request: number;
    readonly supported: boolean;
    readonly remainingUsd: number | null;
  }>();
  const load = useEffectEvent((asked: number) => {
    void fetchBalance({ environmentId, input: { instanceId: entry.instanceId } }).then((result) => {
      const value =
        result._tag === "Success" ? result.value : { supported: false, remainingUsd: null };
      setAnswer({ request: asked, ...value });
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the service for the balance when the card appears or on reload
  useEffect(() => load(request), [request]);
  const loading = answer?.request !== request;
  const remote = answer?.remainingUsd ?? null;
  const left =
    remote !== null
      ? remote * budgets.eurPerUsd
      : typed
        ? typed.amount - Math.max(0, since.spentEur - typed.spentBefore)
        : null;
  return (
    <div data-feature={compact ? undefined : "api-balance"} className="flex flex-col gap-1 text-xs">
      <div className="flex items-center gap-2">
        <span role="status" className="font-medium tabular-nums">
          {loading
            ? gt`Checking the balance…`
            : left === null
              ? gt`Balance unknown`
              : gt`Balance left: ${{ amount: formats.money.format(left) }}`}
        </span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={gt`Reload the balance`}
          data-tip={gt`Reload the balance`}
          disabled={loading}
          onClick={() => {
            today.refresh();
            since.refresh();
            setRequest(request + 1);
          }}
        >
          <RefreshCwIcon />
        </Button>
      </div>
      {!compact && remote === null && !loading ? (
        <>
          <p className="text-muted-foreground">
            {gt`This service does not give its balance to this key. Type the one shown on its website; replies are then subtracted from it.`}
          </p>
          <div className="max-w-56">
            <NumberField
              label={gt`Current balance (${{ currency: budgets.currency }})`}
              value={typed?.amount}
              onCommit={(amount) =>
                budgets.setBudget(entry.instanceId, {
                  balance:
                    amount === undefined
                      ? undefined
                      : { amount, atMs: Date.now(), spentBefore: today.spentEur },
                })
              }
            />
          </div>
        </>
      ) : null}
    </div>
  );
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
  const { billing, monthly, listPrice, plan, plans, detected, limits } = useBilling(entry, budget);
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
      {perUse || billing === "local" ? null : (
        <div data-feature="plan" className="flex flex-wrap items-end gap-2">
          {plans.length > 0 ? (
            <label className="flex flex-col gap-1 text-muted-foreground text-xs">
              {gt`Plan`}
              <select
                className="h-7 rounded-md border bg-background px-2 text-foreground"
                value={budget.planId ?? ""}
                onChange={(event) =>
                  set({ planId: event.target.value || undefined, monthlyEur: undefined })
                }
              >
                <option value="">
                  {detected ? gt`Detected: ${{ plan: detected.name }}` : gt`Not detected`}
                </option>
                {plans.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="max-w-56">
            <NumberField
              label={gt`Price paid per month (${{ currency: budgets.currency }})`}
              value={budget.monthlyEur}
              placeholder={listPrice === undefined ? gt`Not set` : String(listPrice)}
              onCommit={(value) => set({ monthlyEur: value })}
            />
          </div>
        </div>
      )}
      {perUse || monthly === undefined ? null : (
        <PlanValue entry={entry} entries={props.entries} monthly={monthly} />
      )}
      {windows.map((window) => (
        <div key={window.id} className="flex flex-col gap-1">
          <AccountWindow entry={entry} entries={props.entries} window={window} />
          <Capacity entry={entry} entries={props.entries} window={window} plan={plan} />
        </div>
      ))}
      {perUse ? (
        <ApiBalance environmentId={props.environmentId} entry={entry} entries={props.entries} />
      ) : null}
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
                {gt`Used: ${{ used: formats.money.format(usage.spentEur) }}`}
                {" · "}
                {budget.budgetEur === undefined
                  ? gt`No budget set`
                  : gt`Remaining: ${{ remaining: formats.money.format(budget.budgetEur - usage.spentEur) }}`}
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
              label={gt`Budget (${{ currency: budgets.currency }})`}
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
  const draftModels = useComposerDraftStore(
    (store) =>
      (draftKey ? store.draftsByThreadKey[draftKey]?.modelSelectionByProvider : null) ??
      store.stickyModelSelectionByProvider,
  );
  const id = thread?.modelSelection.instanceId ?? picked;
  const entry = entries.find((item) => item.instanceId === id) ?? entries[0];
  return {
    entry,
    model:
      thread?.modelSelection.model ??
      (entry ? draftModels?.[entry.instanceId]?.model : undefined) ??
      entry?.snapshot.models[0]?.slug ??
      null,
    threadRef: thread ? scopeThreadRef(thread.environmentId, thread.id) : null,
  };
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
  const { billing, monthly, plan, limits } = useBilling(props.entry, budget);
  return (
    <button
      type="button"
      data-tip={gt`Quotas and budget`}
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
        {plan ? <span className="font-medium">{plan.name}</span> : null}
        {monthly !== undefined ? (
          <span className="tabular-nums">
            {gt`${{ price: formats.money.format(monthly) }} / month`}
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
    </button>
  );
}

/** The sidebar card of an account paid per use: what is left and what the replies cost. */
function Wallet(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: ProviderInstanceEntry;
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly model: string | null;
  readonly threadRef: ScopedThreadRef | null;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const accountName = useAccountName();
  const name = accountName(props.entry, props.entries);
  return (
    <div
      data-quota-card=""
      className="mx-2 mb-2 flex shrink-0 flex-col gap-1 rounded-lg border bg-card px-2.5 py-2 text-xs"
    >
      <button
        type="button"
        data-tip={gt`Quotas and budget`}
        onClick={props.onOpen}
        className="flex items-center gap-1.5 rounded text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ProviderInstanceIcon
          driverKind={props.entry.driverKind}
          displayName={props.entry.displayName}
          accentColor={props.entry.accentColor}
          accountName={name}
          className="size-3.5"
        />
        <span className="min-w-0 truncate font-medium">{name}</span>
        {props.model ? (
          <span dir="ltr" className="ms-auto min-w-0 truncate text-muted-foreground">
            {props.model}
          </span>
        ) : null}
      </button>
      <ApiBalance
        environmentId={props.environmentId}
        entry={props.entry}
        entries={props.entries}
        compact
      />
      <CostCounters environmentId={props.environmentId} threadRef={props.threadRef} />
    </div>
  );
}

/** Every account with its plan or balance, and the currency they are all shown in. */
export function AccountsOverview() {
  const gt = useGT();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const entries = deriveProviderInstanceEntries(providers).filter((entry) => entry.enabled);
  const budgets = useBudgets();
  const environmentId = usePrimaryEnvironmentId();
  if (environmentId === null) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-muted-foreground text-xs">
          {gt`Currency`}
          <select
            data-feature="currency"
            className="h-7 rounded-md border bg-background px-2 text-foreground"
            value={budgets.currency}
            onChange={(event) => budgets.setCurrency(event.target.value as Currency)}
          >
            {CURRENCIES.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </label>
        {budgets.currency === "USD" ? null : (
          <div className="max-w-48">
            <NumberField
              label={gt`${{ currency: budgets.currency }} per US dollar`}
              value={budgets.eurPerUsd}
              onCommit={(value) => value !== undefined && budgets.setEurPerUsd(value)}
            />
          </div>
        )}
      </div>
      {entries.map((entry) => (
        <AccountRow
          key={entry.instanceId}
          environmentId={environmentId}
          entry={entry}
          entries={entries}
          budgets={budgets}
        />
      ))}
    </div>
  );
}

function QuotaCardModule() {
  const gt = useGT();
  const providers = useAtomValue(primaryServerProvidersAtom);
  const entries = deriveProviderInstanceEntries(providers).filter((entry) => entry.enabled);
  const budgets = useBudgets();
  const instances = useAtomValue(primaryServerSettingsAtom).providerInstances;
  const { entry: active, model, threadRef: activeThread } = useActiveEntry(entries);
  const [open, setOpen] = useState(false);
  const environmentId = usePrimaryEnvironmentId();
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  if (!active || environmentId === null) return null;
  const billing = billingOf(
    active.snapshot.auth,
    instances[active.instanceId],
    (active.snapshot.usageLimits?.windows.length ?? 0) > 0,
  );
  const perUse = billing === "api" || billing === "unknown";
  const openDialog = () => {
    setOpen(true);
    // The same refresh as the Usage page's, so both show the same limits.
    void refreshUsageLimits(
      environmentId,
      () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: true } }),
      false,
    );
  };
  return (
    <div data-feature="quota">
      {perUse ? (
        <Wallet
          key={active.instanceId}
          environmentId={environmentId}
          entry={active}
          entries={entries}
          model={model}
          threadRef={activeThread}
          onOpen={openDialog}
        />
      ) : (
        <Summary
          key={active.instanceId}
          entry={active}
          entries={entries}
          budgets={budgets}
          onOpen={openDialog}
        />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{gt`Quotas and budget`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>{open ? <AccountsOverview /> : null}</DialogPanel>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

export const QuotaCard = studioModule("QuotaCard", QuotaCardModule);
