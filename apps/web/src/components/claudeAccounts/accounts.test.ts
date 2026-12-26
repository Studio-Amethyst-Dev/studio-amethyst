import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  accountStatus,
  isolatedClaudeAccount,
  OPENROUTER_FREE_MODELS,
  openRouterAccount,
} from "./accounts";

describe("studio accounts", () => {
  it("builds an isolated OpenRouter account and rewrites it on a new key", () => {
    const first = openRouterAccount({}, "claudeAgent", "key-1");
    if (first.operation === "remove") throw new Error("unexpected removal");
    const environment = Object.fromEntries(
      first.instance.environment!.map((entry) => [entry.name, entry.value]),
    );
    expect(first.operation).toBe("create");
    expect(environment.ANTHROPIC_BASE_URL).toBe("https://openrouter.ai/api");
    expect(environment.ANTHROPIC_API_KEY).toBe("");
    expect(environment.ANTHROPIC_DEFAULT_HAIKU_MODEL).toBe(OPENROUTER_FREE_MODELS[0]);
    expect(
      first.instance.environment!.find((entry) => entry.name === "ANTHROPIC_AUTH_TOKEN"),
    ).toEqual({ name: "ANTHROPIC_AUTH_TOKEN", value: "key-1", sensitive: true });
    expect(
      openRouterAccount({ [first.instanceId]: first.instance }, "claudeAgent", "key-2"),
    ).toMatchObject({ operation: "upsert", instanceId: first.instanceId });
  });

  it("gives each further Claude account its own folder", () => {
    const next = isolatedClaudeAccount({
      [ProviderInstanceId.make("claude_2")]: {
        driver: ProviderDriverKind.make("claudeAgent"),
        config: { homePath: "~/.claude_compte2" },
      },
    });
    expect(next).toMatchObject({ instance: { config: { homePath: "~/.claude_compte3" } } });
  });

  it("calls a signed-out saved account expired", () => {
    const provider = {
      enabled: true,
      installed: true,
      status: "error" as const,
      auth: { status: "unauthenticated" as const },
    };
    const saved = { driver: ProviderDriverKind.make("claudeAgent") };
    expect(accountStatus(provider, saved)).toBe("expired");
    expect(accountStatus(provider, undefined)).toBe("signedOut");
  });
});
