import {
  newProviderInstanceId,
  takenProviderInstanceIds,
} from "@t3tools/client-runtime/new-provider";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderInstanceConfig,
  type ProviderInstanceEnvironmentVariable,
  type ProviderInstanceMutation,
} from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerSettings } from "@t3tools/contracts/settings";

export type AccountStatus = "connected" | "unverified" | "signedOut" | "expired" | "unconfigured";

/** A key for another service is only known to be wrong once a message is sent with it. */
export const usesOwnEndpoint = (instance: ProviderInstanceConfig | undefined) =>
  instance?.environment?.some(
    (entry) => entry.name === "ANTHROPIC_BASE_URL" || entry.name === "OPENROUTER_API_KEY",
  ) ?? false;

/** `saved` is the account as written in the settings, such as an imported one. */
export function accountStatus(
  provider: Pick<ServerProvider, "enabled" | "installed" | "status" | "auth">,
  saved: ProviderInstanceConfig | undefined,
): AccountStatus {
  if (!provider.enabled || !provider.installed) return "unconfigured";
  if (provider.auth.status === "unauthenticated") return saved ? "expired" : "signedOut";
  if (provider.auth.status !== "authenticated" && provider.status !== "ready") {
    return "unconfigured";
  }
  return usesOwnEndpoint(saved) ? "unverified" : "connected";
}

/** Free OpenRouter models with tool support. Their list changes; more can be added in Settings. */
export const OPENROUTER_FREE_MODELS = [
  "openrouter/free",
  "z-ai/glm-5.3:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
];
export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";
export const OLLAMA_BASE_URL = "http://127.0.0.1:11434";

type Instances = ServerSettings["providerInstances"];

const variable = (
  name: string,
  value: string,
  sensitive = false,
): ProviderInstanceEnvironmentVariable => ({ name, value, sensitive });

/** Every model Claude Code picks on its own, so none of them is a paid Claude model. */
const claudeDefaults = (model: string) =>
  [
    "ANTHROPIC_DEFAULT_OPUS_MODEL",
    "ANTHROPIC_DEFAULT_SONNET_MODEL",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL",
    "CLAUDE_CODE_SUBAGENT_MODEL",
  ].map((name) => variable(name, model));

/** Adds the account, or rewrites the one that already reaches the same service. */
function save(
  instances: Instances,
  instance: ProviderInstanceConfig,
  same: (other: ProviderInstanceConfig) => boolean,
  /** Names the new id when the account itself is left to its number. */
  label = instance.displayName ?? instance.driver,
): ProviderInstanceMutation {
  const existing = Object.entries(instances).find(([, other]) => same(other));
  if (existing) {
    return { operation: "upsert", instanceId: ProviderInstanceId.make(existing[0]), instance };
  }
  const instanceId = newProviderInstanceId(
    {
      driver: instance.driver,
      label,
      instanceIdOverride: null,
    },
    takenProviderInstanceIds({ providerInstances: instances }),
  );
  return { operation: "create", instanceId: ProviderInstanceId.make(instanceId), instance };
}

const environmentValue = (instance: ProviderInstanceConfig, name: string) =>
  instance.environment?.find((entry) => entry.name === name)?.value;

export function openRouterAccount(
  instances: Instances,
  engine: "claudeAgent" | "opencode",
  key: string,
): ProviderInstanceMutation {
  const driver = ProviderDriverKind.make(engine);
  const claude = engine === "claudeAgent";
  return save(
    instances,
    {
      driver,
      displayName: claude ? "OpenRouter (Claude Code)" : "OpenRouter (OpenCode)",
      enabled: true,
      config: claude
        ? { enabled: true, homePath: "~/.claude_openrouter", customModels: OPENROUTER_FREE_MODELS }
        : {
            enabled: true,
            customModels: OPENROUTER_FREE_MODELS.map((model) => `openrouter/${model}`),
          },
      environment: claude
        ? [
            variable("ANTHROPIC_BASE_URL", OPENROUTER_BASE_URL),
            variable("ANTHROPIC_AUTH_TOKEN", key, true),
            variable("ANTHROPIC_API_KEY", ""),
            ...claudeDefaults(OPENROUTER_FREE_MODELS[0]!),
          ]
        : [variable("OPENROUTER_API_KEY", key, true)],
    },
    (other) =>
      other.driver === driver &&
      (claude
        ? environmentValue(other, "ANTHROPIC_BASE_URL") === OPENROUTER_BASE_URL
        : environmentValue(other, "OPENROUTER_API_KEY") !== undefined),
  );
}

export function ollamaAccount(
  instances: Instances,
  models: ReadonlyArray<string>,
): ProviderInstanceMutation {
  const driver = ProviderDriverKind.make("claudeAgent");
  return save(
    instances,
    {
      driver,
      displayName: "Ollama (local)",
      enabled: true,
      config: { enabled: true, homePath: "~/.claude_ollama", customModels: models },
      environment: [
        variable("ANTHROPIC_BASE_URL", OLLAMA_BASE_URL),
        variable("ANTHROPIC_AUTH_TOKEN", "ollama"),
        variable("ANTHROPIC_API_KEY", ""),
        ...claudeDefaults(models[0]!),
      ],
    },
    (other) =>
      other.driver === driver && environmentValue(other, "ANTHROPIC_BASE_URL") === OLLAMA_BASE_URL,
  );
}

/** A further Claude account with its own sign-in folder. */
export function isolatedClaudeAccount(instances: Instances): ProviderInstanceMutation {
  const folders = new Set(
    Object.values(instances).map(
      (instance) => (instance.config as { homePath?: unknown } | undefined)?.homePath,
    ),
  );
  let number = 2;
  while (folders.has(`~/.claude_compte${number}`)) number += 1;
  return save(
    instances,
    {
      driver: ProviderDriverKind.make("claudeAgent"),
      enabled: true,
      config: { enabled: true, homePath: `~/.claude_compte${number}` },
    },
    () => false,
    `Claude ${number}`,
  );
}

/** Turns on the driver's usual account, keeping whatever is already set on it. */
export function defaultAccount(
  instances: Instances,
  driver: ProviderDriverKind,
  config: Record<string, unknown> = {},
): ProviderInstanceMutation {
  const instanceId = ProviderInstanceId.make(driver);
  const current = instances[instanceId];
  return {
    operation: "upsert",
    instanceId,
    instance: {
      ...current,
      driver,
      enabled: true,
      config: {
        ...(current?.config as Record<string, unknown> | undefined),
        ...config,
        enabled: true,
      },
    },
  };
}
