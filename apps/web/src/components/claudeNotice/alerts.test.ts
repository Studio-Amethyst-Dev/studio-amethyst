import { describe, expect, it } from "vite-plus/test";

import { limitAlert } from "./alerts";

describe("limitAlert", () => {
  it("rings once when a window fills and once when it renews", () => {
    const at = (usedPercent: number) => ({ kind: "session" as const, usedPercent });
    expect(limitAlert(undefined, at(100))).toBeNull();
    expect(limitAlert(80, at(100))).toBe("sessionLimit");
    expect(limitAlert(100, at(100))).toBeNull();
    expect(limitAlert(100, at(3))).toBe("sessionReset");
    expect(limitAlert(40, { kind: "weekly", usedPercent: 0 })).toBe("weeklyReset");
    expect(limitAlert(0, at(0))).toBeNull();
  });
});
