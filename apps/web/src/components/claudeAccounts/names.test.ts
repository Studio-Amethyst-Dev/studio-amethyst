import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { accountNumber, customAccountName } from "./names";

const entry = (id: string, isDefault: boolean, displayName?: string) =>
  ({
    instanceId: ProviderInstanceId.make(id),
    driverKind: ProviderDriverKind.make("claudeAgent"),
    enabled: true,
    isDefault,
    snapshot: { displayName },
  }) as unknown as ProviderInstanceEntry;

describe("account names", () => {
  it("numbers the built-in account first and keeps a name the user chose", () => {
    const added = entry("claude_2", false, "Claude Travail");
    const builtIn = entry("claudeAgent", true, "Claude");
    expect(accountNumber(builtIn, [added, builtIn])).toBe(1);
    expect(accountNumber(added, [added, builtIn])).toBe(2);
    expect(customAccountName(builtIn)).toBeNull();
    expect(customAccountName(added)).toBe("Claude Travail");
  });
});
