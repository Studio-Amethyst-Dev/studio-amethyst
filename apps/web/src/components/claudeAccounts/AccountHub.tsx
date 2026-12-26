import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { useAtomValue } from "@effect/atom-react";
import { newChatGptAccount, newChatGptAccountId } from "@t3tools/client-runtime/new-provider";
import {
  isProviderSignedIn,
  isProviderSignInActive,
} from "@t3tools/client-runtime/provider-sign-in";
import { isProviderCheckPending } from "@t3tools/client-runtime/state/provider-instance-display";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceMutation,
} from "@t3tools/contracts/providerInstance";
import { useParams } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  useEnvironmentSettings,
  usePersistEnvironmentProviderInstanceMutation,
} from "../../hooks/useSettings";
import { randomUUID } from "../../lib/utils";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { providersIgnoringCheckedAtAtom, serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ProviderWizardAuthenticationStep } from "../settings/ProviderWizardAuthenticationStep";
import { readProviderAuthCallbackMode } from "../settings/providerSignInRouting";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { WizardHeader, WizardPopup } from "../ui/wizard";
import {
  accountStatus,
  type AccountStatus,
  defaultAccount,
  isolatedClaudeAccount,
  OLLAMA_BASE_URL,
  ollamaAccount,
  OPENROUTER_FREE_MODELS,
  openRouterAccount,
} from "./accounts";
import { AccountName } from "./RenameAccount";
import { useAccountName } from "./names";
import { closeAccountHub, openAccountHub, useAccountHubStore } from "./hubStore";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const ANTIGRAVITY = ProviderDriverKind.make("antigravity");
const CODEX = ProviderDriverKind.make("codex");
const PRODUCTS = { claude: "Claude", antigravity: "Google Antigravity", codex: "Codex / ChatGPT" };
/** Set once the hub has offered itself, so it does not come back on every reload. */
const OFFERED_KEY = "t3code:account-hub-offered";

/** Opens the hub; shown beside the account picker and in the Studio sidebar. */
export function ConnectAccountButton({ className }: { readonly className?: string }) {
  const gt = useGT();
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      className={className}
      data-connect-account=""
      data-feature="accounts"
      onClick={() => openAccountHub()}
    >
      <PlusIcon />
      {gt`Connect an AI account`}
    </Button>
  );
}

/** Starts the sign-in once, as soon as the account's program is there and offers one. */
function StartSignIn({
  environmentId,
  instanceId,
}: {
  readonly environmentId: EnvironmentId;
  readonly instanceId: ProviderInstanceId;
}) {
  const provider = useAtomValue(providersIgnoringCheckedAtAtom(environmentId), (providers) =>
    providers.find((candidate) => candidate.instanceId === instanceId),
  );
  const auth = useEnvironmentQuery(
    serverEnvironment.providerAuthState({ environmentId, input: { instanceId } }),
    useMessages(),
  ).data;
  const start = useAtomCommand(serverEnvironment.startProviderAuth, { reportFailure: false });
  const started = useRef(false);
  const ready =
    provider !== undefined &&
    provider.installed &&
    provider.enabled &&
    auth != null &&
    (auth.methods?.length ?? 0) > 0 &&
    !isProviderSignInActive(auth) &&
    !isProviderSignedIn(provider, auth);
  const driver = provider?.driver;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the click asked for a sign-in the server can only start once the account exists and is checked
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void start({
      environmentId,
      input: {
        instanceId,
        callbackMode: readProviderAuthCallbackMode(environmentId),
        ...(driver === CLAUDE ? { methodId: "claudeai" } : {}),
      },
    });
  }, [ready, start, environmentId, instanceId, driver]);
  return null;
}

function Card(props: {
  readonly title: string;
  readonly description: string;
  readonly driver: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
      <h3 className="flex items-center gap-2 font-medium text-sm">
        <ProviderInstanceIcon
          driverKind={ProviderDriverKind.make(props.driver)}
          displayName={props.title}
          iconClassName="size-4"
        />
        {props.title}
      </h3>
      <p className="break-words text-muted-foreground text-xs">{props.description}</p>
      <div className="mt-auto flex flex-wrap items-center gap-2">{props.children}</div>
    </section>
  );
}

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

function Hub({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const accountName = useAccountName();
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const instances = useEnvironmentSettings(environmentId).providerInstances;
  const persist = usePersistEnvironmentProviderInstanceMutation(environmentId);
  const listModels = useAtomCommand(serverEnvironment.listTextGeneratorModels, {
    reportFailure: false,
  });
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [engine, setEngine] = useState<"claudeAgent" | "opencode">("claudeAgent");
  const [models, setModels] = useState<ReadonlyArray<string> | null>(null);
  const locked = busy || !canManage;

  /** Writes the account; true when it was saved. */
  const save = async (mutation: ProviderInstanceMutation, otherService = false) => {
    setBusy(true);
    setError(null);
    setDone(null);
    // Claude's own models would be refused or billed by another service, so they are hidden there.
    const builtIn =
      providers
        .find((provider) => provider.instanceId === defaultInstanceIdForDriver(CLAUDE))
        ?.models.filter((model) => !model.isCustom) ?? [];
    const result = await persist(
      mutation,
      otherService && mutation.operation !== "remove" && mutation.instance.driver === CLAUDE
        ? {
            setModelsHidden: builtIn.map((model) => ({
              provider: mutation.instanceId,
              model: model.slug,
              hidden: true,
            })),
          }
        : {},
    );
    setBusy(false);
    if (result._tag !== "Failure") return true;
    setError(message(squashAtomCommandFailure(result)));
    return false;
  };

  const signIn = async (mutation: ProviderInstanceMutation) => {
    if (await save(mutation)) openAccountHub(mutation.instanceId, true);
  };

  const claudeSignIn = () => {
    const current = providers.find(
      (provider) => provider.instanceId === defaultInstanceIdForDriver(CLAUDE),
    );
    if (current?.enabled) openAccountHub(current.instanceId, true);
    else void signIn(defaultAccount(instances, CLAUDE));
  };

  const chatGptSignIn = () => {
    const existing = providers.find(
      (provider) =>
        provider.driver === CODEX &&
        (instances[provider.instanceId]?.config as { setupMode?: unknown } | undefined)
          ?.setupMode === "managed",
    );
    if (existing) {
      openAccountHub(existing.instanceId, true);
      return;
    }
    void signIn({
      operation: "create",
      instanceId: newChatGptAccountId(randomUUID()),
      instance: newChatGptAccount(gt({ context: "default name for a ChatGPT account" })`Personal`),
    });
  };

  const detectOllama = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    setModels(null);
    const result = await listModels({
      environmentId,
      input: {
        id: ProviderInstanceId.make("studio-ollama-probe"),
        config: {
          kind: "openaiCompatible",
          baseUrl: `${OLLAMA_BASE_URL}/v1`,
          apiKey: "",
          enabled: true,
        },
        refresh: true,
      },
    });
    setBusy(false);
    if (result._tag === "Failure") {
      const detail = message(squashAtomCommandFailure(result));
      setError(
        gt`Ollama did not answer on ${{ url: OLLAMA_BASE_URL }}. Start it, then try again. (${{ detail }})`,
      );
      return;
    }
    setModels(result.value.models.map((model) => model.id));
  };

  const statusLabel: Record<AccountStatus, string> = {
    connected: gt`Connected ✓`,
    unverified: gt`Key saved, not verified`,
    expired: gt`Expired`,
    signedOut: gt`Signed out`,
    unconfigured: gt`Not configured`,
  };
  const all = deriveProviderInstanceEntries(providers);
  const listed = all.filter((entry) => entry.enabled || instances[entry.instanceId] !== undefined);

  return (
    <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto p-4 text-sm">
      <ul className="flex shrink-0 flex-col gap-1" aria-label={gt`Your accounts`}>
        {listed.map((entry) => {
          const checking = isProviderCheckPending(entry.snapshot);
          const status = accountStatus(entry.snapshot, instances[entry.instanceId]);
          return (
            <li
              key={entry.instanceId}
              className="flex items-center gap-2 rounded-lg border bg-card px-2 py-1.5"
              data-account-status={status}
            >
              <ProviderInstanceIcon
                driverKind={entry.driverKind}
                displayName={entry.displayName}
                accentColor={entry.accentColor}
                accountName={accountName(entry, all)}
                className="size-4"
              />
              <AccountName environmentId={environmentId} entry={entry} entries={all} />
              <span
                className={`shrink-0 rounded-full px-2 text-xs ${
                  status === "connected"
                    ? "bg-primary/25 text-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {checking ? gt`Checking…` : statusLabel[status]}
              </span>
              {!checking && status !== "connected" && status !== "unverified" ? (
                <Button
                  type="button"
                  size="xs"
                  variant={status === "expired" ? "default" : "outline"}
                  disabled={!canManage}
                  onClick={() => openAccountHub(entry.instanceId, true)}
                >
                  {status === "expired" ? gt`Reconnect in one click` : gt`Sign in`}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {canManage ? null : (
        <p role="note">{gt`This session can view providers but can't change their settings.`}</p>
      )}
      {error ? (
        <p role="alert" className="text-destructive-foreground text-xs">
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="rounded-md border border-primary/50 p-2">
          {done}
        </p>
      ) : null}
      {busy ? <Spinner aria-label={gt`Working…`} /> : null}

      <div className="grid shrink-0 grid-cols-2 gap-2 max-sm:grid-cols-1">
        <Card
          driver="claudeAgent"
          title={PRODUCTS.claude}
          description={gt`Pro or Max subscription. An API account can be chosen from the sign-in menu.`}
        >
          <Button type="button" size="sm" disabled={locked} onClick={claudeSignIn}>
            {gt`Sign in with the browser`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => void signIn(isolatedClaudeAccount(instances))}
          >
            {gt`Add a separate account`}
          </Button>
        </Card>

        <Card
          driver="antigravity"
          title={PRODUCTS.antigravity}
          description={gt`Free with a Google account.`}
        >
          <Button
            type="button"
            size="sm"
            disabled={locked}
            onClick={() =>
              void signIn(defaultAccount(instances, ANTIGRAVITY, { authMethod: "oauth-personal" }))
            }
          >
            {gt`Sign in with Google`}
          </Button>
        </Card>

        <Card
          driver="codex"
          title={PRODUCTS.codex}
          description={gt`Uses your ChatGPT subscription.`}
        >
          <Button type="button" size="sm" disabled={locked} onClick={chatGptSignIn}>
            {gt`Sign in with ChatGPT`}
          </Button>
        </Card>

        <Card
          driver="openrouter"
          title={gt`OpenRouter (free models)`}
          description={gt`Adds ${{ models: OPENROUTER_FREE_MODELS.join(", ") }}. On that account, Claude's paid models are hidden.`}
        >
          <form
            className="flex w-full flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void save(openRouterAccount(instances, engine, key.trim()), true).then((saved) => {
                if (!saved) return;
                setKey("");
                setDone(gt`OpenRouter account added.`);
              });
            }}
          >
            <Input
              size="sm"
              type="password"
              autoComplete="off"
              aria-label={gt`OpenRouter API key`}
              placeholder={gt`OpenRouter API key`}
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
            <div role="group" aria-label={gt`Engine`} className="flex gap-1">
              {(["claudeAgent", "opencode"] as const).map((entry) => (
                <Button
                  key={entry}
                  type="button"
                  size="xs"
                  variant={engine === entry ? "secondary" : "ghost"}
                  aria-pressed={engine === entry}
                  onClick={() => setEngine(entry)}
                >
                  {entry === "claudeAgent" ? "Claude Code" : "OpenCode"}
                </Button>
              ))}
            </div>
            <Button type="submit" size="sm" disabled={locked || key.trim() === ""}>
              {gt`Add OpenRouter`}
            </Button>
          </form>
        </Card>

        <Card
          driver="ollama"
          title={gt`Ollama (local and free)`}
          description={gt`Detects the models installed on ${{ url: OLLAMA_BASE_URL }} and runs them with Claude Code.`}
        >
          <Button
            type="button"
            size="sm"
            variant={models ? "outline" : "default"}
            disabled={locked}
            onClick={() => void detectOllama()}
          >
            {gt`Detect my models`}
          </Button>
          {models === null ? null : models.length === 0 ? (
            <p className="text-xs">{gt`Ollama has no model installed yet.`}</p>
          ) : (
            <>
              <p className="w-full break-words text-xs">{models.join(", ")}</p>
              <Button
                type="button"
                size="sm"
                disabled={locked}
                onClick={() =>
                  void save(ollamaAccount(instances, models), true).then((saved) => {
                    if (saved) setDone(gt`Ollama account added.`);
                  })
                }
              >
                {gt`Add these models`}
              </Button>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

/** The one-click connection window, which offers itself while no account is connected. */
function AccountHubModule() {
  const gt = useGT();
  const primary = usePrimaryEnvironmentId();
  // The account belongs to the machine of the thread on screen.
  const routed = useParams({
    strict: false,
    select: (params) => ("environmentId" in params ? (params.environmentId ?? null) : null),
  }) as EnvironmentId | null;
  const environmentId = routed ?? primary;
  const { environments } = useEnvironments();
  const open = useAccountHubStore((state) => state.open);
  const instanceId = useAccountHubStore((state) => state.instanceId);
  const start = useAccountHubStore((state) => state.start);
  const noneConnected = useAtomValue(
    providersIgnoringCheckedAtAtom(primary ?? ("" as EnvironmentId)),
    (providers) =>
      providers.length > 0 &&
      providers.every(
        (provider) =>
          !isProviderCheckPending(provider) && accountStatus(provider, undefined) !== "connected",
      ),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers the hub once, when the server's account checks say nothing is connected
  useEffect(() => {
    if (primary === null || !noneConnected) return;
    try {
      if (sessionStorage.getItem(OFFERED_KEY)) return;
      sessionStorage.setItem(OFFERED_KEY, "1");
    } catch {
      return;
    }
    openAccountHub();
  }, [primary, noneConnected]);

  if (environmentId === null) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeAccountHub();
      }}
    >
      <WizardPopup size="wide">
        <WizardHeader
          title={gt`Direct connection (one click)`}
          description={gt`Sign in to your AI accounts without opening a terminal.`}
        />
        {!open ? null : instanceId === null ? (
          <Hub environmentId={environmentId} />
        ) : (
          <>
            {start ? (
              <StartSignIn key={instanceId} environmentId={environmentId} instanceId={instanceId} />
            ) : null}
            <ProviderWizardAuthenticationStep
              environmentId={environmentId}
              environmentLabel={
                environments.find((entry) => entry.environmentId === environmentId)?.label ?? ""
              }
              instanceId={instanceId}
              onFinish={() => openAccountHub()}
            />
          </>
        )}
      </WizardPopup>
    </Dialog>
  );
}

export const AccountHub = studioModule("AccountHub", AccountHubModule, { floating: true });
