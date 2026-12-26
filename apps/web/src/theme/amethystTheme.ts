// The custom theme's display label is a proper name shown in the theme picker.
/* oxlint-disable t3code/no-untranslated-copy */
import { getStandardThemeColors, toCanonicalThemeColor } from "@t3tools/shared/themeColors";
import type { ThemeColors, ThemeDefinition } from "@t3tools/shared/themePalettes";

import { getCustomThemes, installCustomTheme, updateCustomTheme } from "../themePalette";
import { setAppearanceMode, setTheme } from "../hooks/useTheme";

export const AMETHYST_THEME_ID = "amethyst-dusk";

/** Soft dark plum canvas, lavender active text and amethyst accents. */
export const AMETHYST_PALETTE = {
  canvas: "#121118",
  chrome: "#121118",
  toolbar: "#191722",
  toolbarForeground: "#c4b5fd",
  toolbarBorder: "#262136",
  toolbarControl: "#262136",
  toolbarControlForeground: "#c4b5fd",
  toolbarControlHover: "#342c4a",

  surface: "#191722",
  surfaceRaised: "#262136",
  surfaceOverlay: "#262136",
  text: "#ece9f5",
  textMuted: "#a9a0c2",
  border: "#262136",
  input: "#262136",
  focus: "#8b5cf6",
  accent: "#8b5cf6",
  accentForeground: "#ffffff",
  accentSurface: "color-mix(in srgb, #8b5cf6 20%, #191722)",
  accentSurfaceForeground: "#c4b5fd",

  secondary: "#262136",
  secondaryForeground: "#c4b5fd",
  muted: "#221e2f",
  mutedForeground: "#a9a0c2",
  placeholder: "#8f86a8",
  secondaryLabel: "#c4b5fd",
  iconMuted: "#9f96b8",

  messageSurface: "#191722",
  messageForeground: "#ece9f5",
  messageAction: "#8b5cf6",
  messageActionForeground: "#ffffff",
  messageActionHover: "#a78bfa",

  codeBackground: "#191722",
  codeForeground: "#c4b5fd",
  error: "#e06c88",
  errorForeground: "#fda4af",
  errorSurface: "#3a1d2b",
  warning: "#d4a05a",
  warningForeground: "#f3c98b",
  warningSurface: "#352a1f",
  update: "#8b5cf6",
  updateForeground: "#c4b5fd",
  updateSurface: "#262136",

  sidebar: "#191722",
  sidebarForeground: "#ece9f5",
  sidebarMutedForeground: "#a9a0c2",
  sidebarControlSurface: "#262136",
  sidebarRowHover: "#262136",
  sidebarRowActive: "#32294a",
  sidebarRowSelected: "#3a2d5c",
  sidebarBorder: "#262136",

  terminalBackground: "#121118",
  terminalForeground: "#ece9f5",
  terminalCursor: "#c4b5fd",
  terminalSelection: "#4c3a75",
  terminalScrollbar: "#3b3250",
  terminalScrollbarHover: "#8b5cf6",
  searchMatchBackground: "#4c3a75",
  searchMatchForeground: "#f5f3ff",
  searchMatchActiveBackground: "#8b5cf6",
  searchMatchActiveForeground: "#ffffff",
} as const satisfies Partial<Record<keyof ThemeColors, string>>;

function buildAmethystColors(): ThemeColors {
  const base = getStandardThemeColors("dark");
  const colors = { ...base } as Record<keyof ThemeColors, string>;
  for (const [role, value] of Object.entries(AMETHYST_PALETTE) as Array<
    [keyof ThemeColors, string]
  >) {
    // Contextual color-mix() values are written directly in index.css for this theme.
    if (value.includes("color-mix(")) continue;
    const canonical = toCanonicalThemeColor(value);
    if (canonical) colors[role] = canonical;
  }
  return colors;
}

export function createAmethystThemeDefinition(): ThemeDefinition {
  return {
    id: AMETHYST_THEME_ID,
    label: "Amethyst Dusk",
    appearance: "dark",
    colors: buildAmethystColors(),
  };
}

/**
 * Installs and activates the dark violet palette on a fresh client. An explicit
 * theme choice made later is preserved.
 */
export function startAmethystTheme(): void {
  if (typeof window === "undefined") return;
  const definition = createAmethystThemeDefinition();
  const existing = getCustomThemes().find((theme) => theme.id === AMETHYST_THEME_ID);
  try {
    if (existing) updateCustomTheme(definition);
    else installCustomTheme(definition);
  } catch {
    // A read-only or full storage must not stop the CSS palette from applying.
  }

  let storedTheme: string | null = null;
  try {
    storedTheme = window.localStorage.getItem("t3code:theme");
  } catch {
    return;
  }
  if (storedTheme !== null) return;

  setAppearanceMode("dark");
  setTheme(AMETHYST_THEME_ID);
}
