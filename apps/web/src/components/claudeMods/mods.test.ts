import { describe, expect, it } from "vite-plus/test";

import { mergeClientData } from "./backup";
import { expandModCommand, githubRawUrl, type Mod, modFile, parseModFile, parseMods } from "./mods";

const mod: Mod = {
  format: "amethystmod",
  schemaVersion: 1,
  id: "demo",
  name: "Demo",
  version: "1",
  author: "",
  commands: [{ name: "review", prompt: "Review {{input}} carefully" }],
};

const storage = (values: Record<string, string>) => ({
  values,
  getItem: (key: string) => values[key] ?? null,
  setItem: (key: string, value: string) => {
    values[key] = value;
  },
});

describe("mods", () => {
  it("reads back its own file and refuses styles that fetch", () => {
    expect(parseModFile(modFile(mod))).toEqual({ mod });
    expect(parseModFile(modFile({ ...mod, css: "a{background:url(https://x.test/a)}" }))).toEqual({
      problem: "remoteStyle",
    });
    expect(parseModFile(modFile({ ...mod, commands: [{ name: "clear", prompt: "" }] }))).toEqual({
      problem: "reserved",
    });
  });

  it("expands its command and leaves other text alone", () => {
    expect(expandModCommand("/review the diff", [mod])).toBe("Review the diff carefully");
    expect(expandModCommand("/reviews", [mod])).toBe("/reviews");
  });

  it("keeps an entry it cannot read out of the list without failing", () => {
    expect(parseMods(JSON.stringify({ later: { future: true } }))).toEqual([]);
  });

  it("takes only GitHub links", () => {
    expect(githubRawUrl("https://github.com/a/b/blob/main/x.amethystmod")).toBe(
      "https://raw.githubusercontent.com/a/b/main/x.amethystmod",
    );
    expect(githubRawUrl("https://example.com/x.amethystmod")).toBeNull();
  });
});

describe("mergeClientData", () => {
  it("adds what is missing and replaces nothing", () => {
    const here = storage({ "t3code:studio-settings:v1": '{"volume":1}' });
    mergeClientData(
      JSON.stringify({
        "t3code:studio-settings:v1": '{"volume":0,"keptTurns":5}',
        "t3code:trash:v1": '[{"key":"a"}]',
        "unknown-key": "x",
      }),
      here,
    );
    expect(here.values).toEqual({
      "t3code:studio-settings:v1": '{"volume":1,"keptTurns":5}',
    });
  });
});
