import type { ProviderInstanceConfig } from "@t3tools/contracts/providerInstance";
import type { ServerProviderAuth } from "@t3tools/contracts/server";

/** How an account is paid: a monthly plan, per token, or not at all. */
export type Billing = "subscription" | "api" | "local" | "unknown";

const PAY_PER_USE = new Set([
  "apiKey",
  "amazonBedrock",
  "bedrock",
  "gcp",
  "cloudProvider",
  "gemini-api-key",
  "agent-platform",
]);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i;

export function billingOf(
  auth: Pick<ServerProviderAuth, "status" | "type" | "endpoint">,
  instance: ProviderInstanceConfig | undefined,
  hasLimits: boolean,
): Billing {
  const variable = (name: string) => instance?.environment?.find((entry) => entry.name === name);
  const base = variable("ANTHROPIC_BASE_URL")?.value;
  const endpoint = (typeof base === "string" && base) || auth.endpoint;
  if (endpoint) return LOCAL.test(endpoint) ? "local" : "api";
  // A saved key is sent back without its value.
  if (
    ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY"].some((name) => {
      const entry = variable(name);
      return entry !== undefined && (entry.value !== "" || entry.sensitive);
    })
  ) {
    return "api";
  }
  if (auth.type !== undefined && PAY_PER_USE.has(auth.type)) return "api";
  if (hasLimits || (auth.status === "authenticated" && auth.type !== undefined)) {
    return "subscription";
  }
  return "unknown";
}

/** The monthly price filled in before the user sets one; other plans are left to them. */
export function defaultMonthlyEur(
  driver: string,
  planType: string | undefined,
): number | undefined {
  const plan = planType?.toLowerCase().replace(/[\s_-]+/g, "") ?? "";
  if (plan.includes("free") || driver === "antigravity") return 0;
  return driver === "claudeAgent" && ["pro", "claudepro", "claudeprosubscription"].includes(plan)
    ? 21
    : undefined;
}
