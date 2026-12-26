import { setLocale } from "gt-react";
import { useSyncExternalStore } from "react";

import {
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
  const stored = readStoredLanguage();
  if (stored !== null) return stored;
  return normalizeLanguage(getClientSettings().language) ?? DEFAULT_UI_LANGUAGE;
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

/** Defaults to French on a fresh client while honoring an explicit saved choice. */
export function startUiLanguage(): void {
  if (typeof window === "undefined") return;
  const stored = readStoredLanguage();
  const language = stored ?? normalizeLanguage(getClientSettings().language) ?? DEFAULT_UI_LANGUAGE;
  setUiLanguage(language);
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
