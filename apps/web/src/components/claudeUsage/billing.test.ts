import { describe, expect, it } from "vite-plus/test";

import { billingOf } from "./billing";

describe("billing", () => {
  it("tells a plan from a key and from a local model", () => {
    const signedIn = { status: "authenticated" as const };
    expect(billingOf({ ...signedIn, type: "pro" }, undefined, false)).toBe("subscription");
    expect(billingOf({ ...signedIn, type: "apiKey" }, undefined, false)).toBe("api");
    expect(billingOf({ ...signedIn, endpoint: "http://127.0.0.1:11434" }, undefined, false)).toBe(
      "local",
    );
    expect(billingOf({ status: "unknown" }, undefined, false)).toBe("unknown");
  });
});
