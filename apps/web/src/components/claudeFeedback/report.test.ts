import { describe, expect, it } from "@effect/vitest";

import { anonymize, issueUrl } from "./report";

describe("bug reports", () => {
  it("hides keys, tokens, addresses and user names", () => {
    const hidden = anonymize(
      [
        "OPENAI_API_KEY=sk-proj-abcdefgh12345678",
        "Authorization: Bearer abc.def.ghi123456",
        "C:\\Users\\jane doe\\project and /home/jane/x",
        "mail jane@example.org, url https://jane:hunter2@host/x?access_token=abcdef123456",
        'The session of "My private plan" failed',
      ].join("\n"),
    );
    for (const secret of ["abcdefgh", "abc.def", "jane", "hunter2", "abcdef123456", "private"]) {
      expect(hidden).not.toContain(secret);
    }
    expect(hidden).toContain("C:\\Users\\<user>\\project");
  });

  it("keeps the address of a long issue within bounds", () => {
    const { url, cut } = issueUrl("bug", "Crash", "é😀 ".repeat(5000));
    expect(cut).toBe(true);
    expect(url.length).toBeLessThanOrEqual(7000);
  });
});
