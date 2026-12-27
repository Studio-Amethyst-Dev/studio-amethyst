import { describe, expect, it } from "vite-plus/test";

import { closeTab, EMPTY_TARGET, showTarget, type TabTarget } from "./tabs";

const thread = (id: string): TabTarget => ({ kind: "thread", environmentId: "local", id });

describe("tabs", () => {
  it("gives a new target to the active tab, or selects the tab that already has it", () => {
    const one = showTarget({ tabs: [], active: "" }, thread("a"), "1");
    const two = showTarget(
      { tabs: [...one.tabs, { key: "2", target: EMPTY_TARGET }], active: "2" },
      thread("b"),
      "3",
    );
    expect(two.tabs.map((tab) => [tab.key, tab.target.id])).toEqual([
      ["1", "a"],
      ["2", "b"],
    ]);

    const back = showTarget(two, thread("a"), "4");
    expect(back).toEqual({ tabs: two.tabs, active: "1" });
    expect(closeTab(back, "1")).toEqual({ tabs: [two.tabs[1]], active: "2" });
  });
});
