import { describe, expect, it } from "vite-plus/test";

import { hidesCloudSyncNotice, memoryState } from "./status";

describe("memory state", () => {
  it("is connected only with a free engine or cloud sync", () => {
    expect(memoryState(false, "native")).toEqual({ cloud: false, local: false });
    expect(memoryState(false, "local")).toEqual({ cloud: false, local: true });
    expect(memoryState(true, "native")).toEqual({ cloud: true, local: false });
  });

  it("shows the Cloud Sync notice only to an unconnected Cloud Sync user", () => {
    const notice = "SessionStart:compact says: Cloud Sync: off";
    expect(hidesCloudSyncNotice(notice, false, "native")).toBe(true);
    expect(hidesCloudSyncNotice(notice, false, "model")).toBe(true);
    expect(hidesCloudSyncNotice(notice, false, "cloud")).toBe(false);
    expect(hidesCloudSyncNotice(notice, true, "cloud")).toBe(true);
    expect(hidesCloudSyncNotice("Another notice", false, "native")).toBe(false);
  });
});
