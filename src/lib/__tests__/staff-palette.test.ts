import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../brand-color";
import { PALETTE } from "../design-tokens";

// UX refinement Phase A: the staff workspace palette in globals.css (light theme).
// Guards the contrast decisions so a later token tweak can't quietly drop below WCAG AA.
const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)"));
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(root);
  if (!m) throw new Error(`token --${name} not found`);
  return m[1];
};

describe("staff palette (light)", () => {
  const surface = token("surface");
  const background = token("background");

  it("uses the Marketing Nexus brand: orange accent, charcoal text, warm neutral background", () => {
    expect(token("brand").toLowerCase()).toBe("#ea7a2b");
    expect(token("text").toLowerCase()).toBe("#18181b");
    expect(token("background").toLowerCase()).toBe("#f7f7f5");
  });

  it("keeps every text colour at 4.5:1 or more on cards and on the page background", () => {
    for (const t of ["text", "text-2", "text-3", "brand-text", "focus-ring", "good-ink", "warning-ink", "critical-ink", "info-ink"]) {
      expect(contrastRatio(token(t), surface), `${t} on surface`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(token(t), background), `${t} on background`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("never uses the bright orange as text: text on it is charcoal, including on hover", () => {
    expect(contrastRatio(token("brand"), surface)).toBeLessThan(4.5);
    expect(token("brand-ink").toLowerCase()).toBe("#18181b");
    expect(contrastRatio(token("brand-ink"), token("brand"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("brand-ink"), token("brand-hover"))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token("brand-text"), token("brand-tint"))).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps status text readable on its own tinted background", () => {
    for (const s of ["good", "warning", "critical"]) expect(contrastRatio(token(`${s}-ink`), token(`${s}-bg`)), s).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the amber status visibly different in hue from the orange brand", () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      if (d === 0) return 0;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    expect(hue(token("dot-watch")) - hue(token("brand"))).toBeGreaterThanOrEqual(15);
    expect(hue(token("warning")) - hue(token("brand"))).toBeGreaterThanOrEqual(15);
  });

  it("draws the focus ring in a colour that is neither the brand nor a status colour, at 3:1 or more", () => {
    expect(contrastRatio(token("focus-ring"), surface)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(token("focus-ring"), background)).toBeGreaterThanOrEqual(3);
    expect(token("focus-ring")).not.toBe(token("brand"));
  });

  it("draws AI elements in neutral charcoal: no purple and not the orange brand", () => {
    const ai = token("ai");
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(ai.slice(i, i + 2), 16));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(12);
    expect(ai).not.toBe(token("brand"));
    expect(contrastRatio(ai, surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(ai, token("ai-bg"))).toBeGreaterThanOrEqual(4.5);
  });

  it("matches the palette listed on the design-system page, and every listed pairing passes AA", () => {
    for (const t of PALETTE) {
      expect(token(t.name).toLowerCase(), t.name).toBe(t.hex);
      for (const bg of t.on ?? []) expect(contrastRatio(t.hex, token(bg)), `${t.name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      if (t.inkOn) expect(contrastRatio(t.inkOn, t.hex), `text on ${t.name}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
