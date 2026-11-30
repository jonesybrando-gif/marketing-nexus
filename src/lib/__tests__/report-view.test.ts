import { describe, expect, it } from "vitest";
import { firstView, resolveReportView } from "../report-view";

describe("report view", () => {
  it("keeps anything that isn't an explicit summary on the full report", () => {
    expect(firstView("summary")).toBe("summary");
    expect(firstView("detailed")).toBe("detailed");
    expect(firstView(null)).toBe("detailed");
    expect(firstView("")).toBe("detailed");
    expect(firstView("SUMMARY")).toBe("detailed");
  });
  it("lets ?view= switch for one visit, ignoring junk", () => {
    expect(resolveReportView("summary", "detailed")).toBe("summary");
    expect(resolveReportView("detailed", "summary")).toBe("detailed");
    expect(resolveReportView("everything", "summary")).toBe("summary");
    expect(resolveReportView(undefined, "detailed")).toBe("detailed");
  });
});
