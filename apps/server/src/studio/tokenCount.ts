import type { StudioTokenBackend, StudioTokenCount } from "@t3tools/contracts/studio";
import type { ProviderInstanceConfig } from "@t3tools/contracts/providerInstance";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Option from "effect/Option";

const TIMEOUT = Duration.seconds(6);

/** How many tokens a family writes for one of OpenAI's `o200k_base` tokens, on code and French. */
const FAMILY_FACTORS: ReadonlyArray<readonly [RegExp, number]> = [
  [/qwen/, 1.08],
  [/llama/, 1.12],
  [/deepseek/, 1.1],
  [/mistral|mixtral|codestral|devstral/, 1.15],
  [/glm/, 1.08],
  [/claude/, 1.16],
  [/gemini|gemma/, 1.05],
];

const factorFor = (model: string, fallback: number) =>
  FAMILY_FACTORS.find(([name]) => name.test(model.toLowerCase()))?.[1] ?? fallback;

export function backendOf(input: {
  readonly driver: string;
  readonly model: string;
  readonly environment: Readonly<Record<string, string>>;
}): StudioTokenBackend {
  const base = input.environment.ANTHROPIC_BASE_URL ?? "";
  const model = input.model.toLowerCase();
  if (base.includes(":11434") || model.startsWith("ollama/")) return "ollama";
  if (
    base.includes("openrouter.ai") ||
    model.startsWith("openrouter/") ||
    input.environment.OPENROUTER_API_KEY
  ) {
    return "openrouter";
  }
  if (input.driver === "claudeAgent" || model.includes("claude")) return "claude";
  if (input.driver === "antigravity" || model.includes("gemini")) return "gemini";
  if (input.driver === "codex" || /(^|\/)(gpt|o\d|codex)/.test(model)) return "openai";
  return "other";
}

// The ranks weigh a few megabytes, so they load with the first count.
const openAiEncoder = Effect.runSync(
  Effect.cached(
    Effect.promise(async () => {
      const [{ Tiktoken }, ranks] = await Promise.all([
        import("js-tiktoken/lite"),
        import("js-tiktoken/ranks/o200k_base"),
      ]);
      return new Tiktoken(ranks.default);
    }),
  ),
);

const request = (req: HttpClientRequest.HttpClientRequest) =>
  HttpClient.HttpClient.pipe(
    Effect.flatMap((client) => client.execute(req)),
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.timeout(TIMEOUT),
    Effect.map((body) => body as Record<string, any>),
  );

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  request(
    HttpClientRequest.post(url).pipe(
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.bodyJsonUnsafe(body),
    ),
  );

/** An exact count from the model's own service; none when it cannot be asked. */
const remoteCount = (
  backend: StudioTokenBackend,
  model: string,
  text: string,
  environment: Readonly<Record<string, string>>,
) => {
  const counted = (value: unknown) =>
    typeof value === "number" ? Option.some(value) : Option.none<number>();
  const ask = () => {
    if (backend === "claude") {
      const key = environment.ANTHROPIC_API_KEY;
      if (!key || environment.ANTHROPIC_BASE_URL) return null;
      return post(
        "https://api.anthropic.com/v1/messages/count_tokens",
        { model, messages: [{ role: "user", content: text }] },
        { "x-api-key": key, "anthropic-version": "2023-06-01" },
      ).pipe(Effect.map((body) => counted(body.input_tokens)));
    }
    if (backend === "gemini") {
      const key = environment.GEMINI_API_KEY || environment.GOOGLE_API_KEY;
      if (!key) return null;
      return post(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`,
        { contents: [{ parts: [{ text }] }] },
        { "x-goog-api-key": key },
      ).pipe(Effect.map((body) => counted(body.totalTokens)));
    }
    if (backend === "ollama") {
      // Ollama has no tokenize route; embedding reports how many tokens its tokenizer read.
      return post(`${ollamaUrl(environment)}/api/embed`, {
        model: model.replace(/^ollama\//, ""),
        input: text,
        truncate: false,
      }).pipe(Effect.map((body) => counted(body.prompt_eval_count)));
    }
    return null;
  };
  return (ask() ?? Effect.succeed(Option.none<number>())).pipe(
    Effect.orElseSucceed(() => Option.none<number>()),
  );
};

const ollamaUrl = (environment: Readonly<Record<string, string>>) =>
  (environment.ANTHROPIC_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");

/** The model's real context window, where its service says it. */
const contextWindow = (
  backend: StudioTokenBackend,
  model: string,
  environment: Readonly<Record<string, string>>,
) => {
  const none = Effect.succeed(undefined as number | undefined);
  if (backend === "ollama") {
    return post(`${ollamaUrl(environment)}/api/show`, {
      model: model.replace(/^ollama\//, ""),
    }).pipe(
      Effect.map((body) => {
        const entry = Object.entries(body.model_info ?? {}).find(([name]) =>
          name.endsWith(".context_length"),
        );
        return typeof entry?.[1] === "number" ? entry[1] : undefined;
      }),
      Effect.orElseSucceed(() => undefined),
    );
  }
  if (backend === "openrouter") {
    return request(HttpClientRequest.get("https://openrouter.ai/api/v1/models")).pipe(
      Effect.map((body) => {
        const id = model.replace(/^openrouter\/(?=.+\/)/, "");
        const found = (body.data as ReadonlyArray<Record<string, any>> | undefined)?.find(
          (entry) => entry.id === id,
        );
        return typeof found?.context_length === "number" ? found.context_length : undefined;
      }),
      Effect.orElseSucceed(() => undefined),
    );
  }
  return none;
};

/** Counts a request the way the connector's model would, or as close as this machine can. */
export const countTokens = Effect.fn("studio.countTokens")(function* (input: {
  readonly instance: ProviderInstanceConfig | undefined;
  readonly instanceId: string;
  readonly model: string;
  readonly text: string;
}) {
  const own = Object.fromEntries(
    (input.instance?.environment ?? []).flatMap((entry) =>
      typeof entry.value === "string" ? [[entry.name, entry.value] as const] : [],
    ),
  );
  // An account that sets a key to nothing means it, so its own entries win.
  const environment = { ...process.env, ...own } as Record<string, string>;
  const driver = input.instance?.driver ?? input.instanceId;
  const backend = backendOf({ driver, model: input.model, environment: own });
  const remote =
    input.text === ""
      ? Option.some(0)
      : yield* remoteCount(backend, input.model, input.text, {
          ...environment,
          ANTHROPIC_BASE_URL: own.ANTHROPIC_BASE_URL ?? "",
        });
  const window = yield* contextWindow(backend, input.model, own);
  const extra = window === undefined ? {} : { contextWindow: window };
  if (Option.isSome(remote)) {
    return { tokens: remote.value, backend, method: "service", ...extra } as StudioTokenCount;
  }
  const encoder = yield* openAiEncoder;
  const base = encoder.encode(input.text, [], []).length;
  if (backend === "openai") {
    return { tokens: base, backend, method: "tokenizer", ...extra } as StudioTokenCount;
  }
  const factor = factorFor(input.model, backend === "claude" ? 1.16 : 1.05);
  return {
    tokens: Math.ceil(base * factor),
    backend,
    method: "calibrated",
    ...extra,
  } as StudioTokenCount;
});
