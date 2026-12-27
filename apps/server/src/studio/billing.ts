import type { ProviderInstanceConfig } from "@t3tools/contracts/providerInstance";
import type { StudioApiBalance, StudioModelRates } from "@t3tools/contracts/studio";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HostProcess from "@t3tools/shared/HostProcess";

import { lookupRate } from "../usage/usagePricing.ts";
import * as UsageService from "../usage/UsageService.ts";

/** The official per-token prices of the models asked for, from the table the Usage page uses. */
export const modelRates = Effect.fn("studio.modelRates")(function* (models: ReadonlyArray<string>) {
  const usage = yield* UsageService.UsageService;
  const table = yield* usage.readRates;
  const rates = models.flatMap((model) => {
    const rate = table === null ? null : lookupRate(table, model);
    return rate === null
      ? []
      : [
          {
            model,
            input: rate.inputCostPerToken,
            output: rate.outputCostPerToken,
            cacheRead: rate.cacheReadCostPerToken,
            cacheWrite: rate.cacheCreationCostPerToken,
          },
        ];
  });
  return { rates } satisfies StudioModelRates;
});

const OPENROUTER = "https://openrouter.ai/api/v1";

/** The key an account sends to OpenRouter; null when it does not go through it. */
export function openRouterKey(
  own: Readonly<Record<string, string>>,
  host: Readonly<Record<string, string | undefined>>,
): string | null {
  if (own.OPENROUTER_API_KEY) return own.OPENROUTER_API_KEY;
  const base = `${own.ANTHROPIC_BASE_URL ?? ""} ${own.OPENAI_BASE_URL ?? ""}`;
  if (!base.includes("openrouter.ai")) return null;
  return (
    own.ANTHROPIC_AUTH_TOKEN ||
    own.ANTHROPIC_API_KEY ||
    own.OPENAI_API_KEY ||
    host.OPENROUTER_API_KEY ||
    null
  );
}

const read = (path: string, key: string) =>
  HttpClient.HttpClient.pipe(
    Effect.flatMap((client) =>
      client.execute(
        HttpClientRequest.get(`${OPENROUTER}${path}`).pipe(
          HttpClientRequest.setHeaders({ authorization: `Bearer ${key}` }),
        ),
      ),
    ),
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.timeout(Duration.seconds(8)),
    Effect.map((body) => (body as { data?: Record<string, unknown> }).data ?? {}),
    Effect.orElseSucceed((): Record<string, unknown> => ({})),
  );

/**
 * What is left on an API account. Only OpenRouter publishes it to an ordinary key; Anthropic,
 * OpenAI and Gemini do not, so their balance is typed in by the user.
 */
export const apiBalance = Effect.fn("studio.apiBalance")(function* (
  instance: ProviderInstanceConfig | undefined,
) {
  const own = Object.fromEntries(
    (instance?.environment ?? []).flatMap((entry) =>
      typeof entry.value === "string" ? [[entry.name, entry.value] as const] : [],
    ),
  );
  const key = openRouterKey(own, yield* HostProcess.Environment);
  if (key === null) return { supported: false, remainingUsd: null } satisfies StudioApiBalance;
  const credits = yield* read("/credits", key);
  if (typeof credits.total_credits === "number" && typeof credits.total_usage === "number") {
    return {
      supported: true,
      remainingUsd: credits.total_credits - credits.total_usage,
    } satisfies StudioApiBalance;
  }
  // A key without management rights only knows its own spending limit.
  const limit = (yield* read("/key", key)).limit_remaining;
  return {
    supported: true,
    remainingUsd: typeof limit === "number" ? limit : null,
  } satisfies StudioApiBalance;
});
