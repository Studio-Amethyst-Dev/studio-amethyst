import { describe, expect, it } from "@effect/vitest";

import { isNewer } from "./StudioUpdates.ts";

describe("isNewer", () => {
  it("orders Studio and T3 Code release tags", () => {
    expect(isNewer("beta-1.2", "1.1")).toBe(true);
    expect(isNewer("v1.1", "1.1")).toBe(false);
    expect(isNewer("v0.1.18", "0.1.19-nightly.20261226.6833")).toBe(false);
    expect(isNewer("v0.1.19", "0.1.19-nightly.20261226.6833")).toBe(true);
    expect(isNewer("v0.2.0", "0.1.19")).toBe(true);
    expect(isNewer("latest", "1.1")).toBe(false);
    expect(isNewer("alpha-1.2", "1.2.0-alpha")).toBe(false);
    expect(isNewer("v1.2.0", "1.2.0-alpha")).toBe(true);
  });
});
