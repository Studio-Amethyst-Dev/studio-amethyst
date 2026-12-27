import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useSyncExternalStore } from "react";
import { create } from "zustand";

import { notificationOutput } from "../claudeSettings/sounds";
import { readStudioSettings } from "../claudeSettings/studioSettings";

export const SOUND_STORAGE_KEY = "t3code:completion-sound";
const MAX_NOTICES = 3;

export interface CompletionNotice {
  readonly id: number;
  /** The thread's key, so opening or hiding the thread closes its notice. */
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly instanceId: string;
  readonly model: string;
  readonly projectId: string;
  readonly threadTitle: string;
  readonly open: () => void;
}

export const useCompletionNotices = create<{ readonly notices: ReadonlyArray<CompletionNotice> }>(
  () => ({ notices: [] }),
);

let nextId = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export function dismissNotices(matches: (notice: CompletionNotice) => boolean): void {
  useCompletionNotices.setState(({ notices }) => ({
    notices: notices.filter((notice) => {
      if (!matches(notice)) return true;
      clearTimeout(timers.get(notice.id));
      timers.delete(notice.id);
      return false;
    }),
  }));
}

export function showCompletionNotice(notice: Omit<CompletionNotice, "id">): void {
  const id = (nextId += 1);
  // A thread has one notice at a time, and only the newest few stay on screen.
  dismissNotices((other) => other.key === notice.key);
  useCompletionNotices.setState(({ notices }) => ({
    notices: [...notices, { ...notice, id }],
  }));
  const shown = useCompletionNotices.getState().notices;
  const overflow = new Set(shown.slice(0, -MAX_NOTICES).map((other) => other.id));
  if (overflow.size > 0) dismissNotices((other) => overflow.has(other.id));
  timers.set(
    id,
    setTimeout(
      () => dismissNotices((other) => other.id === id),
      readStudioSettings().noticeSeconds * 1000,
    ),
  );
}

let alerted = "";

/** Two short low notes; the speaker button silences them too. */
export function playAlertSound(requestId: string): void {
  if (requestId === alerted || !isSoundOn()) return;
  alerted = requestId;
  try {
    const context = new AudioContext();
    for (const [index, frequency] of [440, 330].entries()) {
      const start = context.currentTime + index * 0.18;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      oscillator.connect(gain).connect(notificationOutput(context));
      oscillator.start(start);
      oscillator.stop(start + 0.17);
      if (index === 1) oscillator.onended = () => void context.close();
    }
  } catch {
    // No audio device: the red text still warns.
  }
}

const soundListeners = new Set<() => void>();
let soundOverride: boolean | null = null;

/** On unless the user switched it off. */
export function isSoundOn(): boolean {
  if (soundOverride !== null) return soundOverride;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
    soundOverride = null;
  } catch {
    // Still honoured until the page reloads.
    soundOverride = on;
  }
  for (const listener of soundListeners) listener();
}

function subscribeSound(listener: () => void) {
  soundListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    soundListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useSoundOn = () => useSyncExternalStore(subscribeSound, isSoundOn, () => true);
