import { describe, expect, it } from "vite-plus/test";

import { formatTimestamp, nameFromPath } from "./format";

describe("connected software formatting", () => {
  it("writes local date and time to the second", () => {
    expect(formatTimestamp(new Date(2026, 0, 2, 3, 4, 5).toISOString())).toBe(
      "2026-01-02 03:04:05",
    );
  });

  it("names a software from its path", () => {
    expect(nameFromPath("C:\\Program Files\\Blender\\blender.exe")).toBe("blender");
    expect(nameFromPath("/Applications/GIMP.app/")).toBe("GIMP");
    expect(nameFromPath("/usr/bin/ffmpeg")).toBe("ffmpeg");
  });
});
