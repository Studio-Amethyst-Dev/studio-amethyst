import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import { settleLimits } from "./limitReset";

const at = (ms: number) => new Date(ms).toISOString();

describe("settleLimits", () => {
  it("empties a window from the second its reset time is reached", () => {
    const providers = [
      {
        usageLimits: {
          windows: [
            { usedPercent: 100, resetsAt: at(10_000) },
            { usedPercent: 40, resetsAt: at(20_000) },
          ],
        },
      },
    ] as unknown as ReadonlyArray<ServerProvider>;

    expect(settleLimits(providers, 9_999)).toEqual({ providers, nextAt: 10_000 });
    expect(settleLimits(providers, 9_999).providers).toBe(providers);
    const reset = settleLimits(providers, 10_000);
    expect(reset.providers[0]!.usageLimits!.windows.map((window) => window.usedPercent)).toEqual([
      0, 40,
    ]);
    expect(reset.nextAt).toBe(20_000);
  });
});
