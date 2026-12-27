import * as Schema from "effect/Schema";
import { create } from "zustand";

import { useLocalStorage } from "../../hooks/useLocalStorage";

/** `open` is a reopening asked from the settings; the first launch opens it by itself. */
export const useWelcome = create<{ readonly open: boolean }>(() => ({ open: false }));
export const openWelcome = () => useWelcome.setState({ open: true });
export const closeWelcome = () => useWelcome.setState({ open: false });

export const useOnboardingCompleted = () =>
  useLocalStorage("studioAmethyst.onboardingCompleted", false, Schema.Boolean);
