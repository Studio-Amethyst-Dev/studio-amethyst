import {
  DEFAULT_THEME_COLORS,
  readStudioSettings,
  type StudioSettings,
  subscribeStudioSettings,
  type ThemeColorKey,
} from "./studioSettings";

const mix = (color: string, percent: number, over: string) =>
  `color-mix(in srgb, ${color} ${percent}%, ${over})`;

/** The CSS variables of a custom palette; the shades in between are derived from it. */
export function studioThemeVariables(
  colors: Readonly<Record<ThemeColorKey, string>>,
): Record<string, string> {
  const { canvas, sidebar, card, accent, border, text, textMuted, bubble } = colors;
  return {
    "--studio-canvas": canvas,
    "--studio-sidebar": sidebar,
    "--studio-card": card,
    "--studio-bubble": bubble,
    "--studio-border": border,
    "--studio-raised": mix(text, 7, card),
    "--studio-subtle": mix(text, 4, card),
    "--studio-hover": mix(text, 12, card),
    "--studio-accent": accent,
    "--studio-accent-hover": mix(accent, 80, "#ffffff"),
    "--studio-accent-soft": mix(accent, 45, text),
    "--studio-accent-surface": mix(accent, 22, card),
    "--studio-selected": mix(accent, 32, card),
    "--studio-text": text,
    "--studio-muted": textMuted,
    // Unset outside custom mode: the wordmark keeps its own signature colours.
    "--studio-brand-text": text,
    "--studio-brand-accent": accent,
  };
}

export function applyStudioTheme(
  settings: Pick<StudioSettings, "themeMode" | "themeColors">,
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">,
): void {
  const custom = settings.themeMode === "custom";
  const colors = custom ? settings.themeColors : DEFAULT_THEME_COLORS;
  for (const [name, value] of Object.entries(studioThemeVariables(colors))) {
    // The default palette is the stylesheet's own.
    if (custom) style.setProperty(name, value);
    else style.removeProperty(name);
  }
}

export function startStudioTheme(): void {
  if (typeof document === "undefined") return;
  const apply = () => applyStudioTheme(readStudioSettings(), document.documentElement.style);
  apply();
  subscribeStudioSettings(apply);
}
