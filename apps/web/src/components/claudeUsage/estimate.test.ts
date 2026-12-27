import { describe, expect, it } from "vite-plus/test";

import { imageTokens, textTokens } from "./estimate";

describe("request estimate", () => {
  it("counts text and pictures", () => {
    expect(textTokens("abcd".repeat(95))).toBe(100);
    expect(textTokens("漢字")).toBe(2);
    expect(imageTokens(750, 100)).toBe(100);
    expect(imageTokens(4_000, 4_000)).toBe(1_600);
  });
});
