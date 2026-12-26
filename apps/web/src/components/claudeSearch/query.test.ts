import { describe, expect, it } from "vite-plus/test";

import { addFilter, completionFor, type Filter, toSearchInput } from "./query";

const filter = (op: Filter["op"], value: string): Filter => ({ op, value, label: value });

describe("search query", () => {
  it("completes the word being typed", () => {
    expect(completionFor("cube de:cla")).toEqual({
      completion: { kind: "values", op: "de", partial: "cla" },
      rest: "cube ",
    });
    expect(completionFor("%").completion).toEqual({ kind: "flags", partial: "" });
    expect(completionFor("%skill:bl").completion).toEqual({
      kind: "values",
      op: "skill",
      partial: "bl",
    });
    expect(completionFor("apres:").completion).toMatchObject({ op: "après" });
    expect(completionFor("http://x").completion.kind).toBe("operators");
  });

  it("turns chips and words into a request, leaving a half-typed operator out", () => {
    expect(toSearchInput([], "a", 0)).toBeNull();
    expect(toSearchInput([], "red cube %ep", 60)).toMatchObject({
      text: "red cube",
      utcOffsetMinutes: 60,
    });
    expect(
      toSearchInput(
        [
          filter("dans", "thread:t1"),
          filter("contient", "code"),
          filter("flag", "error"),
          filter("heure", "6-11"),
          filter("date", "2026-12-26"),
        ],
        "",
        0,
      ),
    ).toMatchObject({
      threadId: "t1",
      contains: ["code"],
      flags: ["error"],
      hourFrom: 6,
      hourTo: 11,
      after: new Date(2026, 11, 26).toISOString(),
      before: new Date(2026, 11, 27).toISOString(),
    });
  });

  it("replaces single filters and stacks the cumulative ones", () => {
    let filters = addFilter([], filter("dans", "thread:a"));
    filters = addFilter(filters, filter("dans", "project:p"));
    filters = addFilter(filters, filter("flag", "error"));
    filters = addFilter(filters, filter("flag", "long"));
    filters = addFilter(filters, filter("flag", "long"));
    expect(filters.map((entry) => entry.value)).toEqual(["project:p", "error", "long"]);
  });
});
