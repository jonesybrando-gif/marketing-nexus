import { describe, expect, it } from "vitest";
import { rankCostLine, rankDefaultsSummary } from "../rankings";

// The Keyword rankings page builds these sentences as one piece of text, so
// screen readers and copy/paste get the domain and the amount (they used to
// sit in their own elements and read as "Tracking ." and "≈ /month").

describe("rank tracking page text", () => {
  it("names the saved domain in the client defaults summary", () => {
    const s = rankDefaultsSummary("galaxyparties.biz", "United States", "mobile");
    expect(s).toBe("Tracking galaxyparties.biz. New keywords default to United States on mobile; each keyword keeps its own location and device.");
    expect(s).not.toContain("Tracking .");
  });

  it("says when no domain is saved instead of leaving a gap", () => {
    expect(rankDefaultsSummary("  ", "United States", "both")).toMatch(/^No website domain saved yet\. .* on desktop and mobile;/);
  });

  it("shows the monthly amount in the cost line", () => {
    const s = rankCostLine(25, 0.0006);
    expect(s).toBe("Now: 25 tracked items for this client ≈ $0.45/month (about $0.0006 per check, billed by DataForSEO).");
    expect(s).not.toContain("≈ /month");
  });

  it("never leaves the amount blank when the price is unknown", () => {
    expect(rankCostLine(25, Number.NaN)).toContain("≈ unknown/month");
  });
});
