import { describe, expect, it } from "vitest";
import { homeStatusCards } from "../home-status-cards";
import { countStatuses } from "@/lib/client-status";

describe("Home status cards", () => {
  it("accounts for every client: the status cards add up to the total", () => {
    const counts = countStatuses([...Array(9).fill("attention"), "on_track", "on_track", "setup"]);
    const cards = homeStatusCards(counts, 7);
    expect(cards.map((c) => c.key)).toEqual(["clients", "attention", "on_track", "setup"]);
    expect(cards.find((c) => c.key === "clients")!.value).toBe(12);
    const parts = cards.filter((c) => c.key !== "clients").reduce((n, c) => n + c.value, 0);
    expect(parts).toBe(12);
    expect(cards.find((c) => c.key === "setup")!.value).toBe(1);
  });

  it("shows Setup needed even when it is zero, and Data unavailable only when some client has it", () => {
    expect(homeStatusCards(countStatuses(["on_track", "attention"]), 0).map((c) => c.key)).toEqual(["clients", "attention", "on_track", "setup"]);
    const cards = homeStatusCards(countStatuses(["on_track", "unavailable", "setup", "attention"]), 1);
    expect(cards.map((c) => c.key)).toEqual(["clients", "attention", "on_track", "setup", "unavailable"]);
    expect(cards.filter((c) => c.key !== "clients").reduce((n, c) => n + c.value, 0)).toBe(4);
  });

  it("links each card to the existing filtered client list", () => {
    const cards = homeStatusCards(countStatuses(["unavailable", "setup", "attention", "on_track"]), 0);
    expect(Object.fromEntries(cards.map((c) => [c.key, c.href]))).toEqual({
      clients: "/clients",
      attention: "/clients?filter=attention",
      on_track: "/clients?filter=on_track",
      setup: "/clients?filter=setup",
      unavailable: "/clients?filter=unavailable",
    });
  });

  it("never shows setup or missing data in a healthy tone, and says how many are critical", () => {
    const cards = homeStatusCards(countStatuses(["setup", "unavailable", "attention"]), 1, true);
    expect(cards[0].label).toBe("Your clients");
    expect(cards.find((c) => c.key === "setup")!.tone).toBe("setup");
    expect(cards.find((c) => c.key === "unavailable")!.tone).toBe("unavailable");
    expect(cards.find((c) => c.key === "attention")!.sub).toBe("1 critical");
    expect(homeStatusCards(countStatuses(["attention"]), 0)[1].tone).toBe("warning");
  });
});
