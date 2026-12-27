import { describe, expect, it } from "vite-plus/test";

import { logFileName, logName } from "./studioLogs";

describe("studio logs", () => {
  it("names a log by its number, day and hour", () => {
    const log = { id: 2, at: new Date(2026, 11, 26, 23, 41).getTime() };
    expect(logName(log)).toBe("Log 2 26/12/2026 + 23 : 00");
    expect(logFileName(log)).toBe("Log-2-26-12-2026_23h00.log");
  });
});
