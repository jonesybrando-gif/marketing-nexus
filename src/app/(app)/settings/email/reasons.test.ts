import { describe, expect, it } from "vitest";
import { emailFailureReason, kindLabel } from "./reasons";

describe("emailFailureReason", () => {
  it("explains common provider errors in plain words", () => {
    expect(emailFailureReason("Resend 401: API key is invalid")).toMatch(/API key/);
    expect(emailFailureReason("Resend 403: The example.com domain is not verified.")).toMatch(/domain isn't verified/);
    expect(emailFailureReason("Invalid login: 535 5.7.8 Username and Password not accepted")).toMatch(/username or password/);
    expect(emailFailureReason("connect ECONNREFUSED 127.0.0.1:587")).toMatch(/Couldn't connect/);
    expect(emailFailureReason("The operation was aborted due to timeout")).toMatch(/too long/);
    expect(emailFailureReason("550 5.1.1 <x@y.com>: Recipient address rejected: User unknown")).toMatch(/recipient's address/);
    expect(emailFailureReason("Resend 429: Too many requests")).toMatch(/limiting/);
    expect(emailFailureReason("Resend 500: Internal server error")).toMatch(/temporary problem/);
  });

  it("falls back to a generic reason", () => {
    expect(emailFailureReason(null)).toMatch(/didn't say/);
    expect(emailFailureReason("something odd")).toMatch(/returned an error/);
  });
});

describe("kindLabel", () => {
  it("labels known and unknown kinds", () => {
    expect(kindLabel("daily_summary")).toBe("Daily summary");
    expect(kindLabel("new_thing_here")).toBe("new thing here");
  });
});
