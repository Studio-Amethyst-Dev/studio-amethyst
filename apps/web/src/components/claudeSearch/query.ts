import {
  MESSAGE_SEARCH_CONTAINS,
  MESSAGE_SEARCH_FLAGS,
  type MessageSearchInput,
} from "@t3tools/contracts/messageSearch";

export type FilterOp =
  | "de"
  | "dans"
  | "contient"
  | "avant"
  | "après"
  | "date"
  | "heure"
  | "flag"
  | "connecteur"
  | "skill"
  | "logiciel";

type Writable<T> = {
  -readonly [K in keyof T]: T[K] extends ReadonlyArray<infer E> ? E[] : T[K];
};

export interface Filter {
  readonly op: FilterOp;
  /** What the server is asked for; days are `YYYY-MM-DD`, hours `6-11`. */
  readonly value: string;
  readonly label: string;
}

export const OPERATORS = [
  "de",
  "dans",
  "contient",
  "avant",
  "après",
  "date",
  "heure",
] as const satisfies ReadonlyArray<FilterOp>;

/** The operator names in the advanced list, typed after `%`. */
export const FLAG_NAMES = {
  pinned: "epingle",
  code: "code",
  error: "erreur",
  costly: "cout-eleve",
  long: "long",
} as const satisfies Record<(typeof MESSAGE_SEARCH_FLAGS)[number], string>;

export const VALUE_FLAGS = ["connecteur", "skill", "logiciel"] as const;

export const CONTAINS_NAMES = {
  text: "texte",
  link: "liens",
  image: "image",
  video: "vidéo",
  file: "fichier",
  code: "code",
  reasoning: "réflexion",
  diff: "diff",
} as const satisfies Record<(typeof MESSAGE_SEARCH_CONTAINS)[number], string>;

export type Completion =
  | { readonly kind: "operators"; readonly partial: string }
  | { readonly kind: "flags"; readonly partial: string }
  | { readonly kind: "values"; readonly op: FilterOp; readonly partial: string };

/** What the last word being typed asks to complete. */
export function completionFor(input: string): { completion: Completion; rest: string } {
  const start = input.lastIndexOf(" ") + 1;
  const word = input.slice(start);
  const rest = input.slice(0, start);
  const colon = word.indexOf(":");
  if (word.startsWith("%")) {
    const name = colon < 0 ? "" : word.slice(1, colon).toLowerCase();
    const valued = VALUE_FLAGS.find((flag) => flag === name);
    return valued
      ? { completion: { kind: "values", op: valued, partial: word.slice(colon + 1) }, rest }
      : { completion: { kind: "flags", partial: word.slice(1) }, rest };
  }
  if (colon > 0) {
    const typed = word.slice(0, colon).toLowerCase();
    const op = OPERATORS.find((name) => name === (typed === "apres" ? "après" : typed));
    if (op) return { completion: { kind: "values", op, partial: word.slice(colon + 1) }, rest };
  }
  return { completion: { kind: "operators", partial: word }, rest };
}

const dayStart = (day: string, offsetDays = 0) => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year!, month! - 1, date! + offsetDays).toISOString();
};

/** The server request for the chips and words, or null when there is nothing to look for. */
export function toSearchInput(
  filters: ReadonlyArray<Filter>,
  text: string,
  utcOffsetMinutes: number,
): MessageSearchInput | null {
  const words = completionFor(text).completion;
  // A half-typed operator is not searched for as words.
  const searched = (
    words.kind === "operators" ? text : text.slice(0, text.lastIndexOf(" ") + 1)
  ).trim();
  if (filters.length === 0 && searched.length < 2) return null;
  const input: Writable<MessageSearchInput> = {
    text: searched,
    contains: [],
    flags: [],
    utcOffsetMinutes,
  };
  for (const { op, value } of filters) {
    if (op === "de") input.from = value;
    else if (op === "dans") {
      const [kind, id] = value.split(":");
      if (kind === "thread") input.threadId = id as never;
      else input.projectId = id as never;
    } else if (op === "contient") {
      input.contains.push(value as never);
    } else if (op === "flag") input.flags.push(value as never);
    else if (op === "connecteur") input.connector = value;
    else if (op === "skill") input.skill = value;
    else if (op === "logiciel") input.software = value;
    else if (op === "avant") input.before = dayStart(value);
    else if (op === "après") input.after = dayStart(value, 1);
    else if (op === "date") {
      input.after = dayStart(value);
      input.before = dayStart(value, 1);
    } else {
      const [from, to] = value.split("-").map(Number);
      input.hourFrom = from!;
      input.hourTo = to ?? from!;
    }
  }
  return input;
}

/** Only `dans:` and `de:` replace each other; the others add up. */
export function addFilter(filters: ReadonlyArray<Filter>, next: Filter): ReadonlyArray<Filter> {
  const single = next.op !== "contient" && next.op !== "flag";
  return [
    ...filters.filter(
      (filter) => filter.op !== next.op || (!single && filter.value !== next.value),
    ),
    next,
  ];
}
