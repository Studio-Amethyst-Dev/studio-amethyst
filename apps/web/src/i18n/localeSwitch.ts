import { setLocale } from "gt-react";
import { useSyncExternalStore } from "react";

import {
  ensureClientSettingsHydrated,
  getClientSettings,
  subscribeClientSettings,
  updateClientSettings,
} from "../hooks/useSettings";

export const UI_LANGUAGE_STORAGE_KEY = "t3code:ui-language";
export const DEFAULT_UI_LANGUAGE = "fr" as const;

export type UiLanguage = "fr" | "en";

const listeners = new Set<() => void>();

function isUiLanguage(value: unknown): value is UiLanguage {
  return value === "fr" || value === "en";
}

function normalizeLanguage(value: string | null | undefined): UiLanguage | null {
  if (value === null || value === undefined) return null;
  const prefix = value.toLowerCase().split(/[-_]/)[0];
  return isUiLanguage(prefix) ? prefix : null;
}

function readStoredLanguage(): UiLanguage | null {
  if (typeof window === "undefined") return null;
  try {
    return normalizeLanguage(window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function emitChange(): void {
  for (const listener of listeners) listener();
}

export function getUiLanguage(): UiLanguage {
  return normalizeLanguage(getClientSettings().language) ?? "en";
}

export function setUiLanguage(language: UiLanguage): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Still switch the active catalog even when storage is unavailable.
    }
    document.documentElement.lang = language;
  }
  void setLocale(language).catch((error: unknown) => {
    console.warn("Could not switch language", language, error);
  });
  void updateClientSettings({ language }).catch((error: unknown) => {
    console.warn("Could not persist language setting", language, error);
  });
  emitChange();
}

/**
 * French on a client's first run. Afterwards the language setting is left alone, so a choice
 * made in Settings, in any of its languages, is kept.
 */
export function startUiLanguage(): void {
  if (typeof window === "undefined" || readStoredLanguage() !== null) return;
  void ensureClientSettingsHydrated().then(() => {
    // "en" is the schema default; any other value was chosen.
    if (getClientSettings().language === "en") setUiLanguage(DEFAULT_UI_LANGUAGE);
  });
}

export function subscribeUiLanguage(listener: () => void): () => void {
  listeners.add(listener);
  const unsubscribeSettings = subscribeClientSettings(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === UI_LANGUAGE_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    unsubscribeSettings();
    window.removeEventListener("storage", onStorage);
  };
}

export function useUiLanguage(): UiLanguage {
  return useSyncExternalStore(subscribeUiLanguage, getUiLanguage, () => DEFAULT_UI_LANGUAGE);
}
