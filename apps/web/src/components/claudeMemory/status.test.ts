import { describe, expect, it } from "vite-plus/test";

import { memoryState } from "./status";

describe("memory state", () => {
  it("is connected only with a free engine or cloud sync", () => {
    expect(memoryState(false, "native")).toEqual({ cloud: false, local: false });
    expect(memoryState(false, "local")).toEqual({ cloud: false, local: true });
    expect(memoryState(true, "native")).toEqual({ cloud: true, local: false });
  });
});
