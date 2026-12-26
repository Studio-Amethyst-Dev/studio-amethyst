import { describe, expect, it } from "vite-plus/test";

import {
  applyToProject,
  cheapModel,
  DEFAULT_SAVER,
  memoryBlock,
  resolveSaver,
  routingInstruction,
  saverBlock,
  type SaverStore,
  shouldCompact,
  shouldStartFreshWindow,
  stripSaverBlock,
  writeSaver,
} from "./saver";

const empty: SaverStore = { projects: {}, threads: {}, saved: {} };
const on = { ...DEFAULT_SAVER, enabled: true };

describe("token saver settings", () => {
  const draft = { projectKey: "p", threadKey: null };
  const thread = { projectKey: "p", threadKey: "t" };

  it("keeps a choice per thread and per project, the thread winning", () => {
    let store = writeSaver(empty, draft, { enabled: true });
    expect(resolveSaver(store, thread).enabled).toBe(true);
    store = writeSaver(store, thread, { enabled: false });
    expect(resolveSaver(store, thread).enabled).toBe(false);
    expect(resolveSaver(store, draft).enabled).toBe(true);
    expect(resolveSaver(store, { projectKey: "other", threadKey: null })).toEqual(DEFAULT_SAVER);

    store = applyToProject(store, thread);
    expect(store.threads).toEqual({});
    expect(resolveSaver(store, draft).enabled).toBe(false);
  });
});

describe("token saver mechanics", () => {
  it("compacts past the threshold, and again only once the context grew back", () => {
    expect(shouldCompact(DEFAULT_SAVER, 200_000, undefined)).toBe(false);
    expect(shouldCompact(on, 80_001, undefined)).toBe(true);
    expect(shouldCompact(on, 90_000, 85_000)).toBe(false);
    expect(shouldCompact(on, 120_000, 85_000)).toBe(true);
  });

  it("lets the sliding window take over from compaction", () => {
    const window = { ...on, window: true };
    expect(shouldCompact(window, 200_000, undefined)).toBe(false);
    expect(shouldStartFreshWindow(window, 200_000)).toBe(true);
    expect(shouldStartFreshWindow(on, 200_000)).toBe(false);
  });

  it("carries the last messages and changed files into a fresh window", () => {
    const block = memoryBlock(
      [
        { role: "user", text: "first" },
        { role: "assistant", text: "second" },
        { role: "user", text: `${saverBlock("old")}third` },
      ],
      ["a.ts", "a.ts", "b.ts"],
      2,
    );
    expect(block).not.toContain("first");
    expect(block).toContain("Assistant: second");
    expect(block).toContain("User: third");
    expect(block).not.toContain("<token_saver>");
    expect(block).toContain("Files changed so far: a.ts, b.ts");
    expect(stripSaverBlock(`${saverBlock(block)}hello`)).toBe("hello");
  });

  it("names the model side tasks go to, preferring a cheap one", () => {
    expect(
      cheapModel([
        { instanceId: "claudeAgent", model: "claude-opus" },
        { instanceId: "claudeAgent", model: "claude-haiku" },
      ]),
    ).toBe("claudeAgent claude-haiku");
    expect(routingInstruction("opencode ollama/qwen 3")).toContain('model "ollama/qwen 3"');
  });
});
