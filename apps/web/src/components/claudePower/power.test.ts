import { describe, expect, it } from "vite-plus/test";

import { EMPTY_QUEUE } from "../claudeAuto/runner";
import { countdownSeconds, isWorkPending } from "./power";

const idle = {
  runtime: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingBackgroundTasks: [],
};
const prompt = { id: "1", text: "next" };

describe("shut down when done", () => {
  it("waits for a started queue to be empty, paused or not", () => {
    const pending = (queue: typeof EMPTY_QUEUE) => isWorkPending([{ shell: idle, queue }]);
    expect(pending({ ...EMPTY_QUEUE, items: [prompt], paused: true })).toBe(false);
    expect(pending({ ...EMPTY_QUEUE, items: [prompt] })).toBe(true);
    expect(pending({ ...EMPTY_QUEUE, items: [prompt], batch: true, paused: true })).toBe(true);
    expect(pending({ ...EMPTY_QUEUE, batch: true, sent: { messageId: "m", at: 0 } })).toBe(true);
    expect(pending({ ...EMPTY_QUEUE, batch: true })).toBe(false);
  });

  it("always leaves time to cancel", () => {
    expect(countdownSeconds(0)).toBe(5);
    expect(countdownSeconds(120)).toBe(120);
  });
});
