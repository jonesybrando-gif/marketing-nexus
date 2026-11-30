import { describe, expect, it } from "vitest";
import { clampScroll, directorySearch, hasDirectoryState, lastStateKey, parseDirectoryQuery, parseSort, readScroll, scrollKey, sortParam, statusTabFor, effectiveSort } from "../list-context";

describe("Clients list state in the URL", () => {
  it("reads search, status tab and sort", () => {
    expect(parseDirectoryQuery(new URLSearchParams("q=summit&filter=attention&sort=status"))).toEqual({ q: "summit", status: "attention", sort: { key: "priority", desc: true } });
    expect(parseDirectoryQuery({ q: "x", filter: "setup", sort: "name-desc" })).toEqual({ q: "x", status: "setup", sort: { key: "name", desc: true } });
    expect(parseDirectoryQuery({})).toEqual({ q: "", status: "all", sort: { key: "name", desc: false } });
  });
  it("round-trips every state through the URL, defaults left out", () => {
    for (const s of ["", "q=abc", "filter=on_track", "sort=status-asc", "q=a+b&filter=setup&sort=name-desc", "filter=unavailable&sort=status"]) {
      expect(directorySearch(parseDirectoryQuery(new URLSearchParams(s)))).toBe(s);
    }
  });
  it("keeps other parameters (e.g. ?new=1) and trims the search", () => {
    expect(directorySearch({ q: "  hvac ", status: "all", sort: { key: "name", desc: false } }, new URLSearchParams("new=1&q=old"))).toBe("new=1&q=hvac");
  });
  it("maps the old budget filters to the nearest status tab", () => {
    expect(statusTabFor("over")).toBe("attention");
    expect(statusTabFor("under")).toBe("attention");
    expect(statusTabFor("nobudget")).toBe("setup");
    expect(statusTabFor("needs-attention")).toBe("attention");
    expect(statusTabFor("on_track")).toBe("on_track");
    expect(statusTabFor("nonsense")).toBe("all");
    expect(statusTabFor(undefined)).toBe("all");
  });
  it("old column sorts (spend, budget used) fall back to name", () => {
    expect(parseSort("spend")).toEqual({ key: "name", desc: false });
    expect(parseSort("used")).toEqual({ key: "name", desc: false });
    expect(parseSort("priority")).toEqual({ key: "priority", desc: true });
    expect(sortParam({ key: "name", desc: false })).toBeNull();
  });
  it("knows when a bare /clients may restore the last state", () => {
    expect(hasDirectoryState("")).toBe(false);
    expect(hasDirectoryState("?new=1")).toBe(false);
    expect(hasDirectoryState("?filter=setup")).toBe(true);
    expect(hasDirectoryState("q=a")).toBe(true);
  });
});

describe("scroll memory", () => {
  it("keys by path and query, so each search and tab keeps its own position", () => {
    expect(scrollKey("/clients", "")).toBe("mn:scroll:/clients");
    expect(scrollKey("/clients", "filter=attention")).toBe("mn:scroll:/clients?filter=attention");
    expect(scrollKey("/clients", "?filter=attention")).toBe("mn:scroll:/clients?filter=attention");
    expect(scrollKey("/clients", "filter=setup")).not.toBe(scrollKey("/clients", "filter=attention"));
    expect(lastStateKey("/clients")).toBe("mn:last:/clients");
  });
  it("reads stored positions safely", () => {
    expect(readScroll("640")).toBe(640);
    expect(readScroll("12.6")).toBe(13);
    expect(readScroll(null)).toBeNull();
    expect(readScroll("abc")).toBeNull();
    expect(readScroll("-5")).toBeNull();
  });
  it("never scrolls past what the page can show now", () => {
    expect(clampScroll(900, 2000, 800)).toBe(900);
    expect(clampScroll(1500, 2000, 800)).toBe(1200);
    expect(clampScroll(500, 600, 800)).toBe(0);
  });
});

describe("effectiveSort (Needs attention replaces Today's priorities)", () => {
  const byName = { key: "name" as const, desc: false };
  it("lists Needs attention most urgent first until a sort is chosen", () => {
    expect(effectiveSort("attention", byName, false)).toEqual({ key: "priority", desc: true });
    expect(effectiveSort("attention", byName, true)).toEqual(byName);
  });
  it("leaves the other tabs on the chosen or default sort", () => {
    expect(effectiveSort("all", byName, false)).toEqual(byName);
    expect(effectiveSort("on_track", { key: "priority", desc: false }, true)).toEqual({ key: "priority", desc: false });
  });
});
