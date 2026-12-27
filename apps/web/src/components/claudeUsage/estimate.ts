export type ContentKind = "fr" | "en" | "code";

const CHARS_PER_TOKEN: Record<ContentKind, number> = { fr: 2.7, en: 3.8, code: 2.4 };

export function contentKind(text: string): ContentKind {
  const symbols = text.match(/[{}[\]();=<>"]/g)?.length ?? 0;
  if (/```/.test(text) || symbols > text.length * 0.06) return "code";
  const french =
    text.match(/[éèêàùçîïôœ]|\b(le|la|les|une|des|est|pour|avec|dans|et|je|tu|vous)\b/gi)?.length ??
    0;
  return french >= 2 ? "fr" : "en";
}

/** Characters a token by language and content; other scripts run near one. */
export function textTokens(text: string): number {
  const latin = text.replace(/[^ -ɏ\s]/g, "").length;
  return Math.ceil(latin / CHARS_PER_TOKEN[contentKind(text)] + (text.length - latin));
}

/** What a picture costs at its size, capped at the size providers scale it down to. */
export const imageTokens = (width: number, height: number) =>
  Math.min(1_600, Math.ceil((width * height) / 750));

export type Complexity = "code" | "search" | "simple";

export function complexityOf(prompt: string): Complexity {
  if (
    /```|\b(code|implement|fix|refactor|bug|build|test|corrige|implémente|ajoute|modifie|crée)\w*/i.test(
      prompt,
    )
  ) {
    return "code";
  }
  if (/\b(find|search|where|explain|review|cherche|trouve|où|explique|analyse)\w*/i.test(prompt)) {
    return "search";
  }
  return "simple";
}

/** A model's past replies: how much it writes, and how fast, tools included. */
export interface Throughput {
  readonly tokensPerSecond: number;
  readonly outputTokens: number;
}

const COMPLEXITY: Record<Complexity, number> = { simple: 0.4, search: 0.8, code: 1.4 };
/** How much the reply should write, thinking aside. Null until a reply of this model was measured. */
export function expectedOutputTokens(input: {
  readonly measured: Throughput | undefined;
  readonly complexity: Complexity;
}): number | null {
  const { measured } = input;
  if (!measured || measured.outputTokens <= 0) return null;
  return Math.round(measured.outputTokens * COMPLEXITY[input.complexity]);
}
