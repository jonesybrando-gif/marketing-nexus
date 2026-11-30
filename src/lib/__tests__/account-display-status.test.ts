import { describe, expect, it } from "vitest";
import { accountDisplayStatus } from "../account-health";

describe("accountDisplayStatus", () => {
  it("shows the account's own problem even when its login is fine", () => {
    expect(accountDisplayStatus("NEEDS_REAUTH", "ACTIVE")).toBe("NEEDS_REAUTH");
    expect(accountDisplayStatus("PENDING_APPROVAL", "ACTIVE")).toBe("PENDING_APPROVAL");
  });
  it("otherwise follows the login, as before", () => {
    expect(accountDisplayStatus("ACTIVE", "NEEDS_REAUTH")).toBe("NEEDS_REAUTH");
    expect(accountDisplayStatus("ACTIVE", "ACTIVE")).toBe("ACTIVE");
    expect(accountDisplayStatus("ACTIVE", null)).toBe("ACTIVE");
    expect(accountDisplayStatus("ACTIVE")).toBe("ACTIVE");
  });
});
