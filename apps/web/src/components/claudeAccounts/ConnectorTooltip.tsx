import { studioModule } from "../claudeNotice/StudioErrorBoundary";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { useGT } from "gt-react";
import { useEffect, useState } from "react";

import { Tooltip, TooltipPopup } from "../ui/tooltip";

const FULL_NAMES: Readonly<Record<string, string>> = {
  claudeAgent: "Claude Code (Anthropic)",
  codex: "Codex (OpenAI)",
  antigravity: "Google Antigravity",
  opencode: "OpenCode",
  openrouter: "OpenRouter",
  ollama: "Ollama",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

/** OpenRouter and Ollama run through another agent; only the account's name tells them apart. */
export function connectorName(driver: string, account: string): string {
  const base = FULL_NAMES[driver] ?? PROVIDER_DISPLAY_NAMES[driver as ProviderDriverKind] ?? driver;
  const service = /openrouter/i.test(account)
    ? "OpenRouter"
    : /ollama/i.test(account)
      ? "Ollama"
      : null;
  return service === null || base === service ? base : `${service} · ${base}`;
}

/**
 * One tooltip for every connector logo: the logos only carry data attributes, so long lists
 * pay nothing for it.
 */
function ConnectorTooltipHostModule() {
  const gt = useGT();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the pointer with document listeners
  useEffect(() => {
    const logoOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>("[data-connector]") : null;
    const over = (event: PointerEvent) => setAnchor(logoOf(event.target));
    const hide = () => setAnchor(null);
    document.addEventListener("pointerover", over);
    // A click often removes the logo with its menu.
    document.addEventListener("pointerdown", hide, true);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerdown", hide, true);
    };
  }, []);

  if (!anchor?.isConnected) return null;
  const account = anchor.dataset.connectorAccount ?? "";
  const name = connectorName(anchor.dataset.connector ?? "", account);
  return (
    <Tooltip open>
      <TooltipPopup anchor={anchor} side="bottom" describesTrigger={false}>
        <span className="flex flex-col">
          <span className="font-medium">{name}</span>
          {account !== "" && account !== name ? (
            <span className="text-muted-foreground">{gt`Account: ${{ name: account }}`}</span>
          ) : null}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

export const ConnectorTooltipHost = studioModule(
  "ConnectorTooltipHost",
  ConnectorTooltipHostModule,
  { floating: true },
);
