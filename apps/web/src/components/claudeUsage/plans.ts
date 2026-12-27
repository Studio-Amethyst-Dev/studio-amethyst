/** The subscription plans an account can be on, and the currencies their price is shown in. */
export interface Plan {
  readonly id: string;
  /** A product name, the same in every language. */
  readonly name: string;
  /** Public monthly price before local taxes; the user can type what they really pay. */
  readonly usd: number;
  readonly eur: number;
  /** Allowance relative to the provider's first paid plan. */
  readonly capacity: number;
}

const plan = (id: string, name: string, usd: number, eur: number, capacity: number): Plan => ({
  id,
  name,
  usd,
  eur,
  capacity,
});

export const PLANS: Readonly<Record<string, ReadonlyArray<Plan>>> = {
  claudeAgent: [
    plan("free", "Free", 0, 0, 0.2),
    plan("pro", "Pro", 20, 21, 1),
    plan("max5", "Max 5x", 100, 108, 5),
    plan("max20", "Max 20x", 200, 216, 20),
  ],
  codex: [
    plan("free", "Free", 0, 0, 0.2),
    plan("go", "Go", 8, 8, 0.5),
    plan("plus", "Plus", 20, 23, 1),
    plan("pro100", "Pro 100", 100, 103, 5),
    plan("pro200", "Pro 200", 200, 229, 20),
    plan("pro500", "Pro 500", 500, 572, 50),
    plan("business", "Business", 30, 29, 1),
  ],
  antigravity: [
    plan("free", "Free", 0, 0, 0.2),
    plan("pro", "AI Pro", 19.99, 21.99, 1),
    plan("ultra", "AI Ultra", 249.99, 274.99, 10),
  ],
  githubCopilot: [
    plan("free", "Free", 0, 0, 0.2),
    plan("pro", "Pro", 10, 10, 1),
    plan("proplus", "Pro+", 39, 39, 5),
  ],
  cursor: [
    plan("free", "Hobby", 0, 0, 0.2),
    plan("pro", "Pro", 20, 20, 1),
    plan("proplus", "Pro+", 60, 60, 3),
    plan("ultra", "Ultra", 200, 200, 20),
  ],
  kiro: [
    plan("free", "Free", 0, 0, 0.05),
    plan("pro", "Pro", 20, 20, 1),
    plan("proplus", "Pro+", 40, 40, 2),
    plan("power", "Power", 200, 200, 10),
  ],
};

/** The first pattern that matches wins, so the larger plans come first. */
const HINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/max20|ultra(?!.*ai)/, "max20"],
  [/max/, "max5"],
  [/pro500|promax/, "pro500"],
  [/pro200/, "pro200"],
  [/pro100|prolite/, "pro100"],
  [/proplus|pro\+/, "proplus"],
  [/power/, "power"],
  [/ultra/, "ultra"],
  [/plus/, "plus"],
  [/business|team/, "business"],
  [/pro/, "pro"],
  [/free|hobby/, "free"],
  [/go(subscription)?$/, "go"],
];

/** The plan the provider says the account is on; null when it says nothing usable. */
export function detectPlan(
  driver: string,
  auth: { readonly type?: string | undefined; readonly label?: string | undefined },
): Plan | null {
  const plans = PLANS[driver];
  if (!plans) return null;
  for (const source of [auth.label, auth.type]) {
    const text = (source ?? "").toLowerCase().replace(/[\s_-]+/g, "");
    if (text === "") continue;
    for (const [pattern, id] of HINTS) {
      const found = pattern.test(text) ? plans.find((entry) => entry.id === id) : undefined;
      if (found) return found;
    }
  }
  return null;
}

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Units of each currency for one US dollar, until the user types their own. */
export const DEFAULT_RATES: Record<Currency, number> = {
  EUR: 0.92,
  USD: 1,
  GBP: 0.79,
  CHF: 0.88,
  CAD: 1.38,
};

const REGIONS: Readonly<Record<string, Currency>> = { US: "USD", GB: "GBP", CH: "CHF", CA: "CAD" };

/** The currency of the region the app's language is set for; euros when it says nothing. */
export function detectCurrency(language: string): Currency {
  try {
    return REGIONS[new Intl.Locale(language).maximize().region ?? ""] ?? "EUR";
  } catch {
    return "EUR";
  }
}

export const planPrice = (entry: Plan, currency: string, rate: number) =>
  currency === "EUR"
    ? entry.eur
    : currency === "USD"
      ? entry.usd
      : Math.round(entry.usd * rate * 100) / 100;

/** Weighted tokens a first paid plan roughly holds; only used until real usage can be measured. */
const BASE_CAPACITY = { session: 2_000_000, weekly: 20_000_000 };

export const indicativeCapacity = (entry: Plan, window: "session" | "weekly") =>
  Math.round(BASE_CAPACITY[window] * entry.capacity);
