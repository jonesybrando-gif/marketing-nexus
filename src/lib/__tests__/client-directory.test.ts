import { describe, expect, it } from "vitest";
import { parseDirectoryFilter, parseLayout } from "../client-directory";

describe("Clients list layout", () => {
  it("defaults to the list, and keeps the card view for people who chose it", () => {
    expect(parseLayout(undefined)).toBe("list");
    expect(parseLayout("list")).toBe("list");
    expect(parseLayout("grid")).toBe("grid");
    expect(parseLayout("nonsense")).toBe("list");
  });
});

describe("?filter= on /clients", () => {
  it("maps the status quick filters, including Home's links", () => {
    expect(parseDirectoryFilter("attention")).toEqual({ status: "attention", budget: "" });
    expect(parseDirectoryFilter("on_track")).toEqual({ status: "on_track", budget: "" });
    expect(parseDirectoryFilter("setup")).toEqual({ status: "setup", budget: "" });
    expect(parseDirectoryFilter("unavailable")).toEqual({ status: "unavailable", budget: "" });
    expect(parseDirectoryFilter("needs-attention").status).toBe("attention");
  });
  it("keeps the older budget filters working as the budget filter", () => {
    expect(parseDirectoryFilter("over")).toEqual({ status: "all", budget: "over" });
    expect(parseDirectoryFilter("under")).toEqual({ status: "all", budget: "under" });
    expect(parseDirectoryFilter("nobudget")).toEqual({ status: "all", budget: "nobudget" });
  });
  it("falls back to all clients", () => {
    expect(parseDirectoryFilter(undefined)).toEqual({ status: "all", budget: "" });
    expect(parseDirectoryFilter("whatever")).toEqual({ status: "all", budget: "" });
  });
});
