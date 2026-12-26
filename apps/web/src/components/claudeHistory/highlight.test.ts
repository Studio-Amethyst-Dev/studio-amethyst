import { describe, expect, it } from "vite-plus/test";

import { highlightParts, promptExcerpt } from "./highlight";

describe("prompt history highlighting", () => {
  it("marks every word wherever it appears", () => {
    expect(
      highlightParts("Fix the Sidebar, then the sidebar", ["sidebar", "fix"])
        .filter((part) => part.hit)
        .map((part) => part.text),
    ).toEqual(["Fix", "Sidebar", "sidebar"]);
  });

  it("starts the preview near a far match", () => {
    expect(promptExcerpt(`${"a ".repeat(100)}needle`, ["needle"])).toMatch(/^….*needle$/);
  });
});
