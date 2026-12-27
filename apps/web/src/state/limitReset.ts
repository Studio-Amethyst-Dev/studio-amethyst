import type { ServerProvider } from "@t3tools/contracts/server";

/**
 * A limit window whose reset time has passed reads as empty until the provider reports again.
 * `nextAt` is the next reset still to come. Providers without an expired window keep their identity.
 */
export function settleLimits(providers: ReadonlyArray<ServerProvider>, now: number) {
  let nextAt: number | null = null;
  let changed = false;
  const settled = providers.map((provider) => {
    const limits = provider.usageLimits;
    if (!limits) return provider;
    let expired = false;
    const windows = limits.windows.map((window) => {
      const resetsAt = window.resetsAt ? Date.parse(window.resetsAt) : Number.NaN;
      if (resetsAt > now) nextAt = Math.min(nextAt ?? resetsAt, resetsAt);
      if (!(resetsAt <= now) || window.usedPercent === 0) return window;
      expired = true;
      return { ...window, usedPercent: 0 };
    });
    if (!expired) return provider;
    changed = true;
    return { ...provider, usageLimits: { ...limits, windows } };
  });
  return { providers: changed ? settled : providers, nextAt: nextAt as number | null };
}
