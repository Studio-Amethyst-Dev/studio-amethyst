import { describe, expect, it } from "@effect/vitest";

import { approvalUrl, cloudSyncConfigured } from "./memory.ts";

describe("claude-mem status", () => {
  it("reads cloud sync from either settings layout, only with both values", () => {
    const connected = { CLAUDE_MEM_CLOUD_SYNC_TOKEN: "t", CLAUDE_MEM_CLOUD_SYNC_USER_ID: "u" };
    expect(cloudSyncConfigured(JSON.stringify(connected))).toBe(true);
    expect(cloudSyncConfigured(`﻿${JSON.stringify({ env: connected })}`)).toBe(true);
    expect(cloudSyncConfigured('{"CLAUDE_MEM_CLOUD_SYNC_TOKEN":"t"}')).toBe(false);
    expect(cloudSyncConfigured("not json")).toBe(false);
  });

  it("takes only a cmem.ai approval page from the sign-in output", () => {
    const url = "https://cmem.ai/connect?pairing=ab-12";
    expect(approvalUrl(`Approve this computer using your existing cmem.ai account: ${url}`)).toBe(
      url,
    );
    expect(approvalUrl("see https://evil.example/?pairing=ab")).toBeNull();
  });
});
